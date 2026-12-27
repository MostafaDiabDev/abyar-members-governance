-- MVP operations: member administration, poll lifecycle, meetings, minutes, ledger, documents, support, worker.
-- Principle: the runtime role may prepare drafts, but every official transition (publish, close, cancel, schedule,
-- identity change) happens only inside a narrow SECURITY DEFINER function that re-checks the actor itself.
SET LOCAL search_path = portal, pg_catalog;

-- ---------------------------------------------------------------- hardening of 001
-- Without an explicit trailing pg_temp PostgreSQL searches the temp schema FIRST for relations, which would let a
-- role with TEMP privilege shadow members/polls inside these functions.
ALTER FUNCTION guard_vote() SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION guard_poll_children() SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION actor_id() SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION actor_admin() SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION audience_allowed(text) SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION guard_poll() SET search_path = portal, pg_catalog, pg_temp;
ALTER FUNCTION immutable_row() SET search_path = portal, pg_catalog, pg_temp;

CREATE FUNCTION actor_board() RETURNS boolean LANGUAGE sql STABLE SET search_path=portal,pg_catalog,pg_temp
AS $$ SELECT EXISTS(SELECT 1 FROM members WHERE id=actor_id() AND status='active' AND is_board) $$;
-- True for the web/worker logins, false for the schema owner and for code running inside definer functions.
CREATE FUNCTION is_runtime() RETURNS boolean LANGUAGE sql STABLE SET search_path=portal,pg_catalog,pg_temp
AS $$ SELECT NOT pg_has_role(current_user,(SELECT nspowner FROM pg_namespace WHERE nspname='portal'),'MEMBER') $$;

-- ---------------------------------------------------------------- settings: approved policies only, no defaults
ALTER TABLE settings ADD COLUMN updated_by uuid REFERENCES members(id);
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY settings_read ON settings FOR SELECT USING ((SELECT audience_allowed('all')));
CREATE POLICY settings_insert ON settings FOR INSERT WITH CHECK ((SELECT actor_admin()) AND updated_by=(SELECT actor_id()));
CREATE POLICY settings_update ON settings FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK (updated_by=(SELECT actor_id()));
CREATE FUNCTION guard_setting() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.key NOT IN ('policy.result_disclosure','policy.identity_recovery','notifications.email') THEN RAISE EXCEPTION 'unknown_setting' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(NEW.value->'enabled') IS DISTINCT FROM 'boolean' OR length(trim(coalesce(NEW.value->>'reference','')))=0 THEN
  RAISE EXCEPTION 'approval_reference_required' USING ERRCODE='23514'; END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER settings_guard BEFORE INSERT OR UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION guard_setting();
CREATE FUNCTION setting_enabled(k text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp
AS $$ SELECT coalesce((SELECT (value->>'enabled')::boolean FROM settings WHERE key=k),false) $$;

-- ---------------------------------------------------------------- audit
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON audit_events FOR SELECT USING ((SELECT actor_admin()));
-- Before a session exists only authentication events may be written; afterwards only in the actor's own name.
CREATE POLICY audit_insert ON audit_events FOR INSERT WITH CHECK (
 (actor_id() IS NOT NULL AND actor_id=actor_id()) OR (actor_id() IS NULL AND entity_type='auth'));
CREATE INDEX audit_events_created ON audit_events(created_at DESC);
CREATE INDEX audit_events_actor ON audit_events(actor_id);
CREATE FUNCTION write_audit(act text, etype text, eid text, info jsonb) RETURNS void LANGUAGE sql SET search_path=portal,pg_catalog,pg_temp
AS $$ INSERT INTO audit_events(actor_id,action,entity_type,entity_id,details) VALUES(actor_id(),act,etype,eid,coalesce(info,'{}')) $$;

-- ---------------------------------------------------------------- sessions and step-up
ALTER TABLE sessions ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid(), ADD COLUMN device text, ADD COLUMN reauth_at timestamptz;
CREATE UNIQUE INDEX sessions_public_id ON sessions(public_id);
CREATE TABLE step_ups (
 session_hash text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
 stage text NOT NULL CHECK(stage IN ('phone','email')), sid text NOT NULL,
 attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL
);

-- ---------------------------------------------------------------- members
ALTER TABLE members ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION guard_member() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'member_records_are_permanent' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF is_runtime() AND (NOT actor_admin() OR NEW.is_admin OR NEW.totp_secret IS NOT NULL) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.is_admin AND NEW.status<>'active' THEN RAISE EXCEPTION 'last_admin' USING ERRCODE='23514'; END IF;
 IF is_runtime() THEN
  IF NEW.is_admin<>OLD.is_admin OR NEW.phone<>OLD.phone OR NEW.email<>OLD.email THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  -- An enrolled factor can never be removed or swapped by the web application, only by an approved identity request.
  IF OLD.totp_secret IS NOT NULL AND NEW.totp_secret IS DISTINCT FROM OLD.totp_secret THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF (NEW.member_no,NEW.name,NEW.status,NEW.is_board,NEW.joined_at) IS DISTINCT FROM (OLD.member_no,OLD.name,OLD.status,OLD.is_board,OLD.joined_at)
     AND NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 END IF;
 IF (NEW.status,NEW.is_board,NEW.is_admin,NEW.phone,NEW.email) IS DISTINCT FROM (OLD.status,OLD.is_board,OLD.is_admin,OLD.phone,OLD.email)
    AND NEW.auth_version=OLD.auth_version THEN NEW.auth_version=OLD.auth_version+1; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER members_guard BEFORE INSERT OR UPDATE OR DELETE ON members FOR EACH ROW EXECUTE FUNCTION guard_member();

-- ---------------------------------------------------------------- notifications and outbox
CREATE TABLE notification_preferences (member_id uuid PRIMARY KEY REFERENCES members(id), email_enabled boolean NOT NULL DEFAULT false);
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY pref_own ON notification_preferences FOR ALL USING (member_id=(SELECT actor_id())) WITH CHECK (member_id=(SELECT actor_id()));
CREATE INDEX notifications_member ON notifications(member_id,created_at DESC);
CREATE POLICY notification_insert ON notifications FOR INSERT WITH CHECK (actor_id() IS NOT NULL);
CREATE POLICY notification_mark ON notifications FOR UPDATE USING (member_id=(SELECT actor_id())) WITH CHECK (member_id=(SELECT actor_id()));
ALTER TABLE delivery_jobs ADD COLUMN claimed_at timestamptz, ADD COLUMN sent_at timestamptz, ADD COLUMN address_override text;
CREATE INDEX delivery_jobs_due ON delivery_jobs(next_attempt_at) WHERE status IN ('pending','processing');
CREATE FUNCTION queue_email() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF setting_enabled('notifications.email') AND EXISTS(SELECT 1 FROM notification_preferences WHERE member_id=NEW.member_id AND email_enabled) THEN
  INSERT INTO delivery_jobs(notification_id,channel,dedupe_key) VALUES(NEW.id,'email','email:'||NEW.id) ON CONFLICT DO NOTHING;
 END IF; RETURN NULL;
END $$;
CREATE TRIGGER notifications_outbox AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION queue_email();
CREATE FUNCTION notify_many(ids uuid[], t text, stype text, sid uuid) RETURNS void LANGUAGE sql SET search_path=portal,pg_catalog,pg_temp
AS $$ INSERT INTO notifications(member_id,title,source_type,source_id) SELECT m.id,left(t,300),stype,sid FROM members m WHERE m.id=ANY(ids) AND m.status='active' $$;

-- ---------------------------------------------------------------- identity requests (contact change, factor reset, admin transfer)
CREATE TABLE identity_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('contact_change','totp_reset','admin_transfer')),
 subject_id uuid NOT NULL REFERENCES members(id), requested_by uuid NOT NULL REFERENCES members(id),
 new_phone text CHECK(new_phone ~ '^\+[1-9][0-9]{7,14}$'), new_email text CHECK(new_email=lower(new_email)),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 1000), evidence_reference text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('verifying','pending','applied','rejected','cancelled','expired')),
 verify_sid text, verify_attempts integer NOT NULL DEFAULT 0, verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '72 hours',
 decided_by uuid REFERENCES members(id), decided_at timestamptz, decision_note text,
 CHECK((kind='contact_change' AND num_nonnulls(new_phone,new_email)=1) OR (kind<>'contact_change' AND num_nonnulls(new_phone,new_email)=0)),
 CHECK(subject_id=requested_by OR length(trim(coalesce(evidence_reference,'')))>0),
 CHECK(status NOT IN ('applied','rejected') OR (decided_by IS NOT NULL AND decided_by<>requested_by AND decided_by<>subject_id))
);
CREATE UNIQUE INDEX one_open_identity_request ON identity_requests(subject_id,kind) WHERE status IN ('verifying','pending');
CREATE INDEX identity_requests_requester ON identity_requests(requested_by);
ALTER TABLE identity_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY identity_read ON identity_requests FOR SELECT USING (subject_id=(SELECT actor_id()) OR requested_by=(SELECT actor_id()) OR (SELECT actor_board()));
CREATE POLICY identity_insert ON identity_requests FOR INSERT WITH CHECK (requested_by=(SELECT actor_id()) AND (SELECT audience_allowed('all')) AND (
 (kind='contact_change' AND subject_id=requested_by AND status='verifying') OR
 (kind='contact_change' AND subject_id<>requested_by AND status='pending' AND (SELECT actor_board())) OR
 (kind='totp_reset' AND subject_id<>requested_by AND status='pending' AND (SELECT actor_board())) OR
 (kind='admin_transfer' AND subject_id<>requested_by AND status='pending' AND (SELECT actor_admin()))));
CREATE POLICY identity_update ON identity_requests FOR UPDATE USING (requested_by=(SELECT actor_id()) AND status IN ('verifying','pending'))
 WITH CHECK (requested_by=(SELECT actor_id()) AND status IN ('verifying','pending','cancelled'));

CREATE FUNCTION decide_identity_request(rid uuid, approve boolean, note text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE r identity_requests%ROWTYPE; s members%ROWTYPE; a uuid=actor_id(); n uuid;
BEGIN
 IF a IS NULL OR NOT actor_board() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM identity_requests WHERE id=rid FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' OR r.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'request_not_open' USING ERRCODE='23514'; END IF;
 IF a=r.requested_by OR a=r.subject_id THEN RAISE EXCEPTION 'second_person_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM members WHERE id=r.subject_id FOR NO KEY UPDATE;
 IF NOT approve THEN
  UPDATE identity_requests SET status='rejected',decided_by=a,decided_at=clock_timestamp(),decision_note=note WHERE id=rid;
  PERFORM write_audit('identity.rejected','identity_request',rid::text,jsonb_build_object('kind',r.kind,'subject',r.subject_id));
  PERFORM notify_many(ARRAY[r.requested_by],'لم تتم الموافقة على طلب تغيير الهوية','identity',rid);
  RETURN 'rejected';
 END IF;
 IF r.requested_by=r.subject_id THEN
  -- Own request: the new channel was proven by OTP; administrator approves (another board member for the administrator).
  IF r.verified_at IS NULL THEN RAISE EXCEPTION 'channel_not_verified' USING ERRCODE='23514'; END IF;
  IF NOT actor_admin() AND NOT s.is_admin THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 ELSIF NOT setting_enabled('policy.identity_recovery') THEN
  RAISE EXCEPTION 'recovery_policy_not_approved' USING ERRCODE='23514';
 END IF;
 IF r.kind='contact_change' THEN
  UPDATE members SET phone=coalesce(r.new_phone,phone),email=coalesce(r.new_email,email) WHERE id=s.id;
 ELSIF r.kind='totp_reset' THEN
  IF s.totp_secret IS NULL THEN RAISE EXCEPTION 'not_enrolled' USING ERRCODE='23514'; END IF;
  UPDATE members SET totp_secret=NULL,totp_last_step=NULL,auth_version=auth_version+1 WHERE id=s.id;
 ELSE
  IF s.status<>'active' OR NOT s.is_board OR NOT EXISTS(SELECT 1 FROM members WHERE id=r.requested_by AND is_admin AND status='active') THEN RAISE EXCEPTION 'invalid_transfer' USING ERRCODE='23514'; END IF;
  UPDATE members SET is_admin=false WHERE id=r.requested_by;
  UPDATE members SET is_admin=true WHERE id=s.id;
  UPDATE sessions SET revoked_at=now() WHERE member_id=r.requested_by AND revoked_at IS NULL;
 END IF;
 UPDATE sessions SET revoked_at=now() WHERE member_id=s.id AND revoked_at IS NULL;
 UPDATE login_flows SET stage='locked' WHERE member_id=s.id AND stage IN ('phone','email','totp');
 DELETE FROM totp_enrollments WHERE member_id=s.id;
 UPDATE identity_requests SET status='applied',decided_by=a,decided_at=clock_timestamp(),decision_note=note,verify_sid=NULL WHERE id=rid;
 PERFORM write_audit('identity.applied','identity_request',rid::text,jsonb_build_object('kind',r.kind,'subject',r.subject_id,'requested_by',r.requested_by));
 INSERT INTO notifications(member_id,title,source_type,source_id) VALUES(s.id,'تم تعديل بيانات الدخول الخاصة بحسابك وإنهاء جلساتك','identity',rid) RETURNING id INTO n;
 -- Notice to the previous address, independent of preferences; delivered only once an email transport is approved.
 INSERT INTO delivery_jobs(notification_id,channel,dedupe_key,address_override) VALUES(n,'email','identity:'||rid,s.email) ON CONFLICT DO NOTHING;
 RETURN 'applied';
END $$;

-- ---------------------------------------------------------------- contribution ledger
ALTER TABLE share_entries DROP CONSTRAINT share_entries_quantity_delta_check;
ALTER TABLE share_entries ADD COLUMN kind text NOT NULL DEFAULT 'adjustment' CHECK(kind IN ('contribution','adjustment','correction')),
 ADD COLUMN corrects_id uuid UNIQUE REFERENCES share_entries(id),
 ADD CONSTRAINT share_entries_nonzero CHECK(quantity_delta<>0 OR amount_sar<>0),
 ADD CONSTRAINT share_entries_correction CHECK((kind='correction')=(corrects_id IS NOT NULL)),
 ADD CONSTRAINT share_entries_contribution_positive CHECK(kind<>'contribution' OR (quantity_delta>=0 AND amount_sar>=0));
CREATE INDEX share_entries_member ON share_entries(member_id,effective_at);
CREATE POLICY share_insert ON share_entries FOR INSERT WITH CHECK ((SELECT actor_admin()) AND actor_id=(SELECT actor_id()));
CREATE FUNCTION guard_share() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE q numeric; amt numeric; o share_entries%ROWTYPE;
BEGIN
 -- Serialises all ledger writes of one member so that concurrent withdrawals cannot both pass the balance check.
 PERFORM 1 FROM members WHERE id=NEW.member_id FOR NO KEY UPDATE;
 IF NEW.effective_at>clock_timestamp()+interval '1 day' THEN RAISE EXCEPTION 'future_entry' USING ERRCODE='23514'; END IF;
 IF NEW.corrects_id IS NOT NULL THEN
  SELECT * INTO o FROM share_entries WHERE id=NEW.corrects_id;
  IF NOT FOUND OR o.member_id<>NEW.member_id OR o.kind='correction' OR o.quantity_delta<>-NEW.quantity_delta OR o.amount_sar<>-NEW.amount_sar THEN
   RAISE EXCEPTION 'invalid_correction' USING ERRCODE='23514'; END IF;
 END IF;
 SELECT coalesce(sum(quantity_delta),0),coalesce(sum(amount_sar),0) INTO q,amt FROM share_entries WHERE member_id=NEW.member_id;
 IF q+NEW.quantity_delta<0 OR amt+NEW.amount_sar<0 THEN RAISE EXCEPTION 'negative_balance' USING ERRCODE='23514'; END IF;
 NEW.created_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER shares_guard BEFORE INSERT ON share_entries FOR EACH ROW EXECUTE FUNCTION guard_share();
CREATE TRIGGER dividends_immutable BEFORE UPDATE OR DELETE ON dividends FOR EACH ROW EXECUTE FUNCTION immutable_row();

-- ---------------------------------------------------------------- documents
ALTER TABLE documents ADD COLUMN category text NOT NULL DEFAULT 'other' CHECK(category IN ('governance','policy','report','minutes','certificate','statement','other')),
 ADD COLUMN created_by uuid REFERENCES members(id), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE document_versions ADD COLUMN filename text NOT NULL DEFAULT 'document', ADD COLUMN created_by uuid REFERENCES members(id),
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN published_at timestamptz,
 ADD COLUMN scan_status text NOT NULL DEFAULT 'pending' CHECK(scan_status IN ('pending','clean','infected')),
 ADD CONSTRAINT published_version_clean CHECK(published_at IS NULL OR scan_status='clean');
CREATE INDEX documents_owner ON documents(owner_id);
CREATE POLICY document_insert ON documents FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()) AND status='draft');
CREATE POLICY document_update ON documents FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
DROP POLICY document_version_read ON document_versions;
CREATE POLICY document_version_read ON document_versions FOR SELECT USING ((SELECT actor_admin()) OR
 (published_at IS NOT NULL AND scan_status='clean' AND EXISTS(SELECT 1 FROM documents d WHERE d.id=document_id)));
CREATE POLICY document_version_insert ON document_versions FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()) AND published_at IS NULL);
CREATE POLICY document_version_update ON document_versions FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE FUNCTION guard_document() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'document_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER documents_guard BEFORE UPDATE OR DELETE ON documents FOR EACH ROW EXECUTE FUNCTION guard_document();
CREATE FUNCTION guard_document_version() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'scan_status'-'published_at') IS DISTINCT FROM (to_jsonb(OLD)-'scan_status'-'published_at')
    OR (OLD.scan_status<>'pending' AND NEW.scan_status<>OLD.scan_status) OR (OLD.published_at IS NOT NULL AND NEW.published_at IS DISTINCT FROM OLD.published_at)
 THEN RAISE EXCEPTION 'document_version_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER document_versions_guard BEFORE UPDATE OR DELETE ON document_versions FOR EACH ROW EXECUTE FUNCTION guard_document_version();

-- ---------------------------------------------------------------- polls
ALTER TABLE polls ADD COLUMN published_at timestamptz, ADD COLUMN published_by uuid REFERENCES members(id), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX polls_due ON polls(closes_at) WHERE status='published';
CREATE INDEX votes_option ON votes(poll_id,option_id);
CREATE INDEX eligible_voters_member ON eligible_voters(member_id);
CREATE TABLE poll_documents (poll_id uuid REFERENCES polls(id), document_version_id uuid REFERENCES document_versions(id), PRIMARY KEY(poll_id,document_version_id));
CREATE TRIGGER poll_documents_guard BEFORE INSERT OR UPDATE OR DELETE ON poll_documents FOR EACH ROW EXECUTE FUNCTION guard_poll_children();
ALTER TABLE poll_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY poll_document_read ON poll_documents FOR SELECT USING (EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id));
CREATE POLICY poll_document_insert ON poll_documents FOR INSERT WITH CHECK ((SELECT actor_admin()));
CREATE POLICY poll_document_delete ON poll_documents FOR DELETE USING ((SELECT actor_admin()));
DROP POLICY poll_read ON polls;
CREATE POLICY poll_read ON polls FOR SELECT USING (actor_admin() OR ((status IN ('published','closed') OR (status='cancelled' AND published_at IS NOT NULL)) AND audience_allowed(audience)));
CREATE POLICY poll_insert ON polls FOR INSERT WITH CHECK ((SELECT actor_admin()) AND status='draft' AND created_by=(SELECT actor_id()));
CREATE POLICY poll_update ON polls FOR UPDATE USING ((SELECT actor_admin()) AND status='draft') WITH CHECK (status='draft');
CREATE POLICY option_insert ON poll_options FOR INSERT WITH CHECK ((SELECT actor_admin()));
CREATE POLICY option_delete ON poll_options FOR DELETE USING ((SELECT actor_admin()));
ALTER TABLE voting_rules ENABLE ROW LEVEL SECURITY;
-- Members may read the rule governing a poll they can see (transparency); only the administrator registers rules.
CREATE POLICY rule_read ON voting_rules FOR SELECT USING ((SELECT actor_admin()) OR EXISTS(SELECT 1 FROM polls p WHERE p.rule_id=voting_rules.id));
CREATE POLICY rule_insert ON voting_rules FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));

CREATE FUNCTION publish_poll(pid uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE p polls%ROWTYPE; customs int; yes int; no int; n int; dv record;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM polls WHERE id=pid FOR UPDATE;
 IF NOT FOUND OR p.status<>'draft' THEN RAISE EXCEPTION 'poll_not_draft' USING ERRCODE='23514'; END IF;
 IF p.closes_at<=clock_timestamp() THEN RAISE EXCEPTION 'poll_dates_passed' USING ERRCODE='23514'; END IF;
 SELECT count(*) FILTER(WHERE kind='custom'),count(*) FILTER(WHERE kind='yes'),count(*) FILTER(WHERE kind='no') INTO customs,yes,no FROM poll_options WHERE poll_id=pid;
 IF p.kind='survey' THEN
  IF customs<2 OR yes+no>0 OR EXISTS(SELECT 1 FROM poll_options WHERE poll_id=pid AND kind='abstain') THEN RAISE EXCEPTION 'invalid_options' USING ERRCODE='23514'; END IF;
 ELSE
  IF customs>0 OR yes<>1 OR no<>1 THEN RAISE EXCEPTION 'invalid_options' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM voting_rules WHERE id=p.rule_id AND approved_at<=clock_timestamp()) THEN RAISE EXCEPTION 'rule_not_approved' USING ERRCODE='23514'; END IF;
 END IF;
 IF p.kind='minutes_approval' THEN
  SELECT v.id,v.document_id,v.scan_status,m.audience,m.status AS mstatus INTO dv FROM minute_versions mv JOIN document_versions v ON v.id=mv.document_version_id
   JOIN minutes mi ON mi.id=mv.minute_id JOIN meetings m ON m.id=mi.meeting_id WHERE mv.id=p.minute_version_id;
  IF dv.audience<>p.audience THEN RAISE EXCEPTION 'audience_mismatch' USING ERRCODE='23514'; END IF;
  IF dv.mstatus<>'held' THEN RAISE EXCEPTION 'meeting_not_held' USING ERRCODE='23514'; END IF;
  IF dv.scan_status<>'clean' THEN RAISE EXCEPTION 'document_not_ready' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM polls o WHERE o.minute_version_id=p.minute_version_id AND o.id<>pid AND o.status IN ('published','closed')) THEN RAISE EXCEPTION 'minutes_already_submitted' USING ERRCODE='23505'; END IF;
  -- The exact version being approved becomes readable to its audience at the same instant.
  UPDATE document_versions SET published_at=clock_timestamp() WHERE id=dv.id AND published_at IS NULL;
  UPDATE documents SET status='published' WHERE id=dv.document_id AND status<>'published';
 END IF;
 IF EXISTS(SELECT 1 FROM poll_documents pd JOIN document_versions v ON v.id=pd.document_version_id JOIN documents d ON d.id=v.document_id
   WHERE pd.poll_id=pid AND (v.published_at IS NULL OR d.status<>'published' OR NOT (d.scope='all' OR (d.scope='board' AND p.audience='board')))) THEN
  RAISE EXCEPTION 'document_not_ready' USING ERRCODE='23514'; END IF;
 INSERT INTO eligible_voters(poll_id,member_id) SELECT pid,m.id FROM members m WHERE m.status='active' AND (p.audience='all' OR m.is_board);
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n=0 THEN RAISE EXCEPTION 'empty_electorate' USING ERRCODE='23514'; END IF;
 UPDATE polls SET status='published',published_at=clock_timestamp(),published_by=actor_id() WHERE id=pid;
 PERFORM write_audit('poll.published','poll',pid::text,jsonb_build_object('eligible',n,'kind',p.kind,'audience',p.audience,'rule',p.rule_id));
 PERFORM notify_many(ARRAY(SELECT member_id FROM eligible_voters WHERE poll_id=pid),'تصويت جديد متاح: '||p.title,'poll',pid);
 RETURN n;
END $$;

CREATE FUNCTION cancel_poll(pid uuid, why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE p polls%ROWTYPE;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM polls WHERE id=pid FOR UPDATE;
 IF NOT FOUND OR p.status NOT IN ('draft','published') OR (p.status='published' AND p.closes_at<=clock_timestamp()) THEN RAISE EXCEPTION 'poll_not_cancellable' USING ERRCODE='23514'; END IF;
 IF length(trim(coalesce(why,'')))<5 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE='23514'; END IF;
 UPDATE polls SET status='cancelled',cancellation_reason=trim(why) WHERE id=pid;
 PERFORM write_audit('poll.cancelled','poll',pid::text,jsonb_build_object('from',p.status,'reason',trim(why)));
 IF p.status='published' THEN PERFORM notify_many(ARRAY(SELECT member_id FROM eligible_voters WHERE poll_id=pid),'تم إلغاء التصويت: '||p.title,'poll',pid); END IF;
END $$;

-- Closing depends solely on server time, so any caller may trigger it; there is no early close.
CREATE FUNCTION close_poll(pid uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE p polls%ROWTYPE; r voting_rules%ROWTYPE; snap jsonb; e bigint; y bigint; n bigint; ab bigint; need bigint; part bigint;
BEGIN
 SELECT * INTO p FROM polls WHERE id=pid FOR UPDATE;
 IF NOT FOUND OR p.status<>'published' OR clock_timestamp()<p.closes_at THEN RETURN false; END IF;
 SELECT count(*) INTO e FROM eligible_voters WHERE poll_id=pid;
 SELECT jsonb_build_object('kind',p.kind,'eligible',e,'voted',(SELECT count(*) FROM votes WHERE poll_id=pid),'options',
  (SELECT jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'kind',o.kind,'count',(SELECT count(*) FROM votes v WHERE v.poll_id=pid AND v.option_id=o.id)) ORDER BY o.kind DESC,o.label) FROM poll_options o WHERE o.poll_id=pid)) INTO snap;
 IF p.kind<>'survey' THEN
  SELECT * INTO STRICT r FROM voting_rules WHERE id=p.rule_id;
  SELECT count(*) FILTER(WHERE o.kind='yes'),count(*) FILTER(WHERE o.kind='no'),count(*) FILTER(WHERE o.kind='abstain') INTO y,n,ab
   FROM votes v JOIN poll_options o ON o.poll_id=v.poll_id AND o.id=v.option_id WHERE v.poll_id=pid;
  need=(e*r.quorum_numerator+r.quorum_denominator-1)/r.quorum_denominator;
  part=y+n+CASE WHEN r.abstention_counts_for_quorum THEN ab ELSE 0 END;
  snap=snap||jsonb_build_object('yes',y,'no',n,'abstain',ab,'required',need,'participation',part,
   'outcome',CASE WHEN part<need THEN 'no_quorum' WHEN y>n THEN 'approved' ELSE 'not_approved' END,
   'rule',jsonb_build_object('id',r.id,'label',r.label,'quorum_numerator',r.quorum_numerator,'quorum_denominator',r.quorum_denominator,'abstention_counts_for_quorum',r.abstention_counts_for_quorum,'approval_reference',r.approval_reference));
 END IF;
 INSERT INTO results(poll_id,snapshot,calculation_version,closed_at) VALUES(pid,snap,'sql-1',clock_timestamp());
 UPDATE polls SET status='closed' WHERE id=pid;
 INSERT INTO audit_events(actor_id,action,entity_type,entity_id,details) VALUES(NULL,'poll.closed','poll',pid::text,'{"by":"server_time"}');
 PERFORM notify_many(ARRAY(SELECT id FROM members WHERE is_admin),'أُغلق التصويت واحتُسبت النتيجة: '||p.title,'poll',pid);
 RETURN true;
END $$;
CREATE FUNCTION close_due_polls() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE x uuid; n int=0;
BEGIN FOR x IN SELECT id FROM polls WHERE status='published' AND closes_at<=clock_timestamp() ORDER BY id LOOP IF close_poll(x) THEN n=n+1; END IF; END LOOP; RETURN n; END $$;
-- Turnout only: who has voted, never what they chose. Interim choices are not offered to administration.
CREATE FUNCTION poll_turnout(pid uuid) RETURNS TABLE(member_id uuid, name text, voted boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp
AS $$ SELECT m.id,m.name,EXISTS(SELECT 1 FROM votes v WHERE v.poll_id=e.poll_id AND v.member_id=e.member_id) FROM eligible_voters e JOIN members m ON m.id=e.member_id WHERE e.poll_id=pid AND actor_admin() ORDER BY m.name $$;

-- Aggregate results reach members only if the disclosure policy was approved and recorded.
DROP POLICY result_read ON results;
CREATE POLICY result_read ON results FOR SELECT USING ((SELECT actor_admin()) OR ((SELECT setting_enabled('policy.result_disclosure')) AND EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id)));
CREATE TABLE result_certifications (
 poll_id uuid PRIMARY KEY REFERENCES results(poll_id), certified_by uuid NOT NULL REFERENCES members(id), statement text NOT NULL CHECK(length(trim(statement))>0),
 snapshot_sha256 text NOT NULL, certified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE result_certifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY certification_read ON result_certifications FOR SELECT USING (EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id));
CREATE POLICY certification_insert ON result_certifications FOR INSERT WITH CHECK ((SELECT actor_admin()) AND certified_by=(SELECT actor_id()));
CREATE FUNCTION guard_certification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN NEW.snapshot_sha256=(SELECT encode(sha256(convert_to(snapshot::text,'UTF8')),'hex') FROM results WHERE poll_id=NEW.poll_id); NEW.certified_at=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER certification_hash BEFORE INSERT ON result_certifications FOR EACH ROW EXECUTE FUNCTION guard_certification();
CREATE TRIGGER certification_immutable BEFORE UPDATE OR DELETE ON result_certifications FOR EACH ROW EXECUTE FUNCTION immutable_row();

-- ---------------------------------------------------------------- meetings
ALTER TABLE meetings ADD COLUMN kind text NOT NULL DEFAULT 'general' CHECK(kind IN ('assembly','board','general')), ADD COLUMN description text NOT NULL DEFAULT '',
 ADD COLUMN online_url text CHECK(online_url ~ '^https://'), ADD COLUMN cancellation_reason text, ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN reminded_at timestamptz,
 ADD CONSTRAINT board_meeting_audience CHECK(kind<>'board' OR audience='board'), ADD CONSTRAINT assembly_audience CHECK(kind<>'assembly' OR audience='all'),
 ADD CONSTRAINT meeting_cancel_reason CHECK(status<>'cancelled' OR length(trim(cancellation_reason))>0);
CREATE INDEX meetings_start ON meetings(starts_at);
CREATE INDEX meeting_invites_member ON meeting_invites(member_id);
DROP POLICY meeting_read ON meetings;
CREATE POLICY meeting_read ON meetings FOR SELECT USING ((SELECT actor_admin()) OR (status IN ('scheduled','held','cancelled') AND audience_allowed(audience)
 AND EXISTS(SELECT 1 FROM meeting_invites i WHERE i.meeting_id=meetings.id AND i.member_id=(SELECT actor_id()))));
CREATE POLICY meeting_insert ON meetings FOR INSERT WITH CHECK ((SELECT actor_admin()) AND status='draft' AND created_by=(SELECT actor_id()));
CREATE POLICY meeting_update ON meetings FOR UPDATE USING ((SELECT actor_admin()) AND status='draft') WITH CHECK (status='draft');
CREATE POLICY agenda_insert ON agenda_items FOR INSERT WITH CHECK ((SELECT actor_admin()));
CREATE POLICY agenda_delete ON agenda_items FOR DELETE USING ((SELECT actor_admin()));
CREATE TABLE meeting_changes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, meeting_id uuid NOT NULL REFERENCES meetings(id), actor_id uuid NOT NULL REFERENCES members(id),
 previous jsonb NOT NULL, reason text NOT NULL CHECK(length(trim(reason))>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meeting_changes_meeting ON meeting_changes(meeting_id);
ALTER TABLE meeting_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY meeting_change_read ON meeting_changes FOR SELECT USING (EXISTS(SELECT 1 FROM meetings m WHERE m.id=meeting_id));
CREATE TRIGGER meeting_changes_immutable BEFORE UPDATE OR DELETE ON meeting_changes FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TABLE meeting_documents (meeting_id uuid REFERENCES meetings(id), document_version_id uuid REFERENCES document_versions(id), PRIMARY KEY(meeting_id,document_version_id));
ALTER TABLE meeting_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY meeting_document_read ON meeting_documents FOR SELECT USING (EXISTS(SELECT 1 FROM meetings m WHERE m.id=meeting_id));
CREATE POLICY meeting_document_insert ON meeting_documents FOR INSERT WITH CHECK ((SELECT actor_admin()));
CREATE FUNCTION guard_meeting() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.status IN ('held','cancelled') THEN RAISE EXCEPTION 'meeting_final' USING ERRCODE='23514'; END IF;
 IF OLD.status='scheduled' AND NEW.status='draft' THEN RAISE EXCEPTION 'meeting_final' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER meetings_guard BEFORE UPDATE OR DELETE ON meetings FOR EACH ROW EXECUTE FUNCTION guard_meeting();
CREATE FUNCTION guard_meeting_children() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE m meetings%ROWTYPE;
BEGIN
 SELECT * INTO m FROM meetings WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.meeting_id ELSE NEW.meeting_id END FOR SHARE;
 IF m.status IN ('held','cancelled') THEN RAISE EXCEPTION 'meeting_final' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='attendance' AND (m.status<>'scheduled' OR m.starts_at>clock_timestamp()) THEN RAISE EXCEPTION 'meeting_not_started' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='meeting_invites' AND TG_OP='UPDATE' AND m.starts_at<=clock_timestamp() THEN RAISE EXCEPTION 'meeting_started' USING ERRCODE='23514'; END IF;
 -- Nested on purpose: PL/pgSQL resolves every NEW field of an expression, and only this table has document_version_id.
 IF TG_TABLE_NAME='meeting_documents' AND TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM document_versions v JOIN documents d ON d.id=v.document_id
    WHERE v.id=NEW.document_version_id AND v.published_at IS NOT NULL AND d.status='published' AND (d.scope='all' OR (d.scope='board' AND m.audience='board'))) THEN
   RAISE EXCEPTION 'document_not_ready' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER agenda_guard BEFORE INSERT OR UPDATE OR DELETE ON agenda_items FOR EACH ROW EXECUTE FUNCTION guard_meeting_children();
CREATE TRIGGER invites_guard BEFORE UPDATE OR DELETE ON meeting_invites FOR EACH ROW EXECUTE FUNCTION guard_meeting_children();
CREATE TRIGGER attendance_guard BEFORE INSERT OR UPDATE OR DELETE ON attendance FOR EACH ROW EXECUTE FUNCTION guard_meeting_children();
CREATE TRIGGER meeting_documents_guard BEFORE INSERT OR DELETE ON meeting_documents FOR EACH ROW EXECUTE FUNCTION guard_meeting_children();
-- An RSVP belongs to the invited person alone; administration can neither answer nor alter it.
CREATE POLICY invite_respond ON meeting_invites FOR UPDATE USING (member_id=(SELECT actor_id()) AND (SELECT audience_allowed('all'))) WITH CHECK (member_id=(SELECT actor_id()));
ALTER TABLE attendance ADD COLUMN marked_at timestamptz NOT NULL DEFAULT now();
CREATE POLICY attendance_insert ON attendance FOR INSERT WITH CHECK ((SELECT actor_admin()) AND marked_by=(SELECT actor_id()));
CREATE POLICY attendance_update ON attendance FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK (marked_by=(SELECT actor_id()));

CREATE FUNCTION schedule_meeting(mid uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE m meetings%ROWTYPE; n int;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM meetings WHERE id=mid FOR UPDATE;
 IF NOT FOUND OR m.status<>'draft' THEN RAISE EXCEPTION 'meeting_not_draft' USING ERRCODE='23514'; END IF;
 IF m.starts_at<=clock_timestamp() THEN RAISE EXCEPTION 'meeting_dates_passed' USING ERRCODE='23514'; END IF;
 IF coalesce(trim(m.location),'')='' AND m.online_url IS NULL THEN RAISE EXCEPTION 'meeting_place_required' USING ERRCODE='23514'; END IF;
 INSERT INTO meeting_invites(meeting_id,member_id) SELECT mid,x.id FROM members x WHERE x.status='active' AND (m.audience='all' OR x.is_board);
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE meetings SET status='scheduled' WHERE id=mid;
 PERFORM write_audit('meeting.scheduled','meeting',mid::text,jsonb_build_object('invited',n));
 PERFORM notify_many(ARRAY(SELECT member_id FROM meeting_invites WHERE meeting_id=mid),'دعوة اجتماع: '||m.title,'meeting',mid);
 RETURN n;
END $$;
CREATE FUNCTION reschedule_meeting(mid uuid, s timestamptz, e timestamptz, loc text, url text, why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE m meetings%ROWTYPE;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM meetings WHERE id=mid FOR UPDATE;
 IF NOT FOUND OR m.status<>'scheduled' OR m.starts_at<=clock_timestamp() THEN RAISE EXCEPTION 'meeting_not_changeable' USING ERRCODE='23514'; END IF;
 IF s<=clock_timestamp() THEN RAISE EXCEPTION 'meeting_dates_passed' USING ERRCODE='23514'; END IF;
 IF coalesce(trim(loc),'')='' AND url IS NULL THEN RAISE EXCEPTION 'meeting_place_required' USING ERRCODE='23514'; END IF;
 IF length(trim(coalesce(why,'')))<5 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE='23514'; END IF;
 INSERT INTO meeting_changes(meeting_id,actor_id,previous,reason) VALUES(mid,actor_id(),jsonb_build_object('starts_at',m.starts_at,'ends_at',m.ends_at,'location',m.location,'online_url',m.online_url),trim(why));
 -- A response given for another time is no longer an answer to this invitation.
 IF s<>m.starts_at OR e<>m.ends_at THEN UPDATE meeting_invites SET response='pending',response_at=NULL WHERE meeting_id=mid; END IF;
 UPDATE meetings SET starts_at=s,ends_at=e,location=loc,online_url=url,reminded_at=NULL WHERE id=mid;
 PERFORM write_audit('meeting.rescheduled','meeting',mid::text,jsonb_build_object('reason',trim(why)));
 PERFORM notify_many(ARRAY(SELECT member_id FROM meeting_invites WHERE meeting_id=mid),'تغيير موعد أو مكان الاجتماع: '||m.title,'meeting',mid);
END $$;
CREATE FUNCTION cancel_meeting(mid uuid, why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE m meetings%ROWTYPE;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM meetings WHERE id=mid FOR UPDATE;
 IF NOT FOUND OR m.status NOT IN ('draft','scheduled') OR EXISTS(SELECT 1 FROM attendance WHERE meeting_id=mid) THEN RAISE EXCEPTION 'meeting_final' USING ERRCODE='23514'; END IF;
 IF length(trim(coalesce(why,'')))<5 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE='23514'; END IF;
 UPDATE meetings SET status='cancelled',cancellation_reason=trim(why) WHERE id=mid;
 PERFORM write_audit('meeting.cancelled','meeting',mid::text,jsonb_build_object('reason',trim(why)));
 PERFORM notify_many(ARRAY(SELECT member_id FROM meeting_invites WHERE meeting_id=mid),'تم إلغاء الاجتماع: '||m.title,'meeting',mid);
END $$;
-- Freezes attendance. Every invitee must have an explicit record: RSVP is never converted into attendance.
CREATE FUNCTION finalize_meeting(mid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE m meetings%ROWTYPE;
BEGIN
 IF NOT actor_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM meetings WHERE id=mid FOR UPDATE;
 IF NOT FOUND OR m.status<>'scheduled' OR m.starts_at>clock_timestamp() THEN RAISE EXCEPTION 'meeting_not_started' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM meeting_invites i LEFT JOIN attendance a USING(meeting_id,member_id) WHERE i.meeting_id=mid AND a.member_id IS NULL) THEN RAISE EXCEPTION 'attendance_incomplete' USING ERRCODE='23514'; END IF;
 UPDATE meetings SET status='held' WHERE id=mid;
 PERFORM write_audit('meeting.held','meeting',mid::text,jsonb_build_object('present',(SELECT count(*) FROM attendance WHERE meeting_id=mid AND present)));
END $$;

-- ---------------------------------------------------------------- minutes, resolutions, follow-up
ALTER TABLE minute_versions ADD COLUMN change_note text, ADD COLUMN created_by uuid REFERENCES members(id), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE TRIGGER minutes_immutable BEFORE UPDATE OR DELETE ON minutes FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER minute_versions_immutable BEFORE UPDATE OR DELETE ON minute_versions FOR EACH ROW EXECUTE FUNCTION immutable_row();
DROP POLICY minutes_read ON minutes; DROP POLICY minutes_version_read ON minute_versions; DROP POLICY resolution_read ON resolutions;
CREATE POLICY minutes_version_read ON minute_versions FOR SELECT USING ((SELECT actor_admin()) OR EXISTS(SELECT 1 FROM document_versions d WHERE d.id=document_version_id));
CREATE POLICY minutes_read ON minutes FOR SELECT USING ((SELECT actor_admin()) OR EXISTS(SELECT 1 FROM minute_versions v WHERE v.minute_id=minutes.id));
CREATE POLICY minutes_insert ON minutes FOR INSERT WITH CHECK ((SELECT actor_admin()));
CREATE POLICY minutes_version_insert ON minute_versions FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));
-- Members learn "approved" only from a certified result; administration sees the raw state.
CREATE FUNCTION minute_version_state(vid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT CASE WHEN p.status='published' THEN 'voting'
   WHEN c.poll_id IS NOT NULL THEN r.snapshot->>'outcome'
   WHEN actor_admin() THEN 'awaiting_certification' ELSE 'voting' END
  FROM polls p LEFT JOIN results r ON r.poll_id=p.id LEFT JOIN result_certifications c ON c.poll_id=p.id
  WHERE p.minute_version_id=vid AND p.status IN ('published','closed') ORDER BY p.published_at DESC LIMIT 1),'draft') $$;
ALTER TABLE resolutions ADD COLUMN body text NOT NULL DEFAULT '', ADD COLUMN reference text UNIQUE, ADD COLUMN created_by uuid REFERENCES members(id),
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN published_at timestamptz;
CREATE POLICY resolution_read ON resolutions FOR SELECT USING ((SELECT actor_admin()) OR (published_at IS NOT NULL AND EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id)));
CREATE POLICY resolution_insert ON resolutions FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()) AND published_at IS NULL);
CREATE POLICY resolution_update ON resolutions FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE FUNCTION guard_resolution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'resolution_immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM results r JOIN polls p ON p.id=r.poll_id JOIN result_certifications c ON c.poll_id=r.poll_id
    WHERE r.poll_id=NEW.poll_id AND p.kind='decision' AND r.snapshot->>'outcome'='approved') THEN RAISE EXCEPTION 'result_not_certified_approved' USING ERRCODE='23514'; END IF;
 ELSIF (to_jsonb(NEW)-'status'-'published_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'published_at') OR (OLD.published_at IS NOT NULL AND NEW.published_at IS DISTINCT FROM OLD.published_at) OR OLD.status='archived' THEN
  RAISE EXCEPTION 'resolution_immutable' USING ERRCODE='23514';
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER resolutions_guard BEFORE INSERT OR UPDATE OR DELETE ON resolutions FOR EACH ROW EXECUTE FUNCTION guard_resolution();
CREATE TABLE action_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK(length(trim(title))>0), resolution_id uuid REFERENCES resolutions(id), meeting_id uuid REFERENCES meetings(id),
 assignee_id uuid NOT NULL REFERENCES members(id), due_on date NOT NULL, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','done','cancelled')),
 created_by uuid NOT NULL REFERENCES members(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(num_nonnulls(resolution_id,meeting_id)=1)
);
CREATE INDEX action_items_assignee ON action_items(assignee_id); CREATE INDEX action_items_resolution ON action_items(resolution_id); CREATE INDEX action_items_meeting ON action_items(meeting_id);
ALTER TABLE action_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY action_read ON action_items FOR SELECT USING ((SELECT actor_admin()) OR (assignee_id=(SELECT actor_id()) AND (SELECT audience_allowed('all'))));
CREATE POLICY action_insert ON action_items FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));
CREATE POLICY action_update ON action_items FOR UPDATE USING ((SELECT actor_admin()) OR (assignee_id=(SELECT actor_id()) AND status IN ('open','in_progress'))) WITH CHECK ((SELECT actor_admin()) OR status IN ('open','in_progress','done'));

-- ---------------------------------------------------------------- news, support, import/export history
ALTER TABLE news ADD COLUMN created_by uuid REFERENCES members(id), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN archived_at timestamptz;
DROP POLICY news_read ON news;
CREATE POLICY news_read ON news FOR SELECT USING ((SELECT actor_admin()) OR (published_at<=now() AND archived_at IS NULL AND audience_allowed(audience)));
CREATE POLICY news_insert ON news FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()) AND published_at IS NULL);
CREATE POLICY news_update ON news FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE FUNCTION guard_news() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.published_at IS NOT NULL AND (TG_OP='DELETE' OR (to_jsonb(NEW)-'archived_at') IS DISTINCT FROM (to_jsonb(OLD)-'archived_at') OR OLD.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'news_immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER news_guard BEFORE UPDATE OR DELETE ON news FOR EACH ROW EXECUTE FUNCTION guard_news();
ALTER TABLE support_requests ADD COLUMN subject text NOT NULL DEFAULT '', ADD CONSTRAINT support_status CHECK(status IN ('pending','in_progress','resolved'));
CREATE INDEX support_requests_member ON support_requests(member_id);
CREATE TABLE support_messages (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, request_id uuid NOT NULL REFERENCES support_requests(id), author_id uuid NOT NULL REFERENCES members(id), body text NOT NULL CHECK(length(trim(body))>0), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX support_messages_request ON support_messages(request_id);
ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY; ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_read ON support_requests FOR SELECT USING ((SELECT actor_admin()) OR (member_id=(SELECT actor_id()) AND (SELECT audience_allowed('all'))));
CREATE POLICY support_insert ON support_requests FOR INSERT WITH CHECK (member_id=(SELECT actor_id()) AND status='pending' AND (SELECT audience_allowed('all')));
CREATE POLICY support_update ON support_requests FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE POLICY support_message_read ON support_messages FOR SELECT USING (EXISTS(SELECT 1 FROM support_requests r WHERE r.id=request_id));
CREATE POLICY support_message_insert ON support_messages FOR INSERT WITH CHECK (author_id=(SELECT actor_id()) AND EXISTS(SELECT 1 FROM support_requests r WHERE r.id=request_id));
CREATE TRIGGER support_messages_immutable BEFORE UPDATE OR DELETE ON support_messages FOR EACH ROW EXECUTE FUNCTION immutable_row();
ALTER TABLE imports ADD COLUMN kind text NOT NULL DEFAULT 'members' CHECK(kind IN ('members','shares')), ADD COLUMN filename text, ADD COLUMN file_sha256 text, ADD COLUMN payload jsonb, ADD COLUMN error_count integer NOT NULL DEFAULT 0,
 ADD COLUMN expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour', ADD COLUMN committed_at timestamptz;
ALTER TABLE imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY import_read ON imports FOR SELECT USING ((SELECT actor_admin()));
CREATE POLICY import_insert ON imports FOR INSERT WITH CHECK ((SELECT actor_admin()) AND actor_id=(SELECT actor_id()) AND status='preview');
CREATE POLICY import_update ON imports FOR UPDATE USING ((SELECT actor_admin()) AND actor_id=(SELECT actor_id()) AND status='preview') WITH CHECK (actor_id=(SELECT actor_id()));
CREATE TABLE exports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL REFERENCES members(id), kind text NOT NULL, entity_id uuid, row_count integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE exports ENABLE ROW LEVEL SECURITY;
CREATE POLICY export_read ON exports FOR SELECT USING ((SELECT actor_admin()));
CREATE POLICY export_insert ON exports FOR INSERT WITH CHECK ((SELECT actor_admin()) AND actor_id=(SELECT actor_id()));
CREATE TRIGGER exports_immutable BEFORE UPDATE OR DELETE ON exports FOR EACH ROW EXECUTE FUNCTION immutable_row();
-- Published valuations/dividends stay private: RLS closed until their module is approved.
ALTER TABLE valuations ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- worker entry points (separate login, EXECUTE only)
CREATE FUNCTION run_maintenance() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE polls_closed int; reminders int=0; flows int; sess int; lim int; m record;
BEGIN
 polls_closed=close_due_polls();
 FOR m IN SELECT id,title FROM meetings WHERE status='scheduled' AND reminded_at IS NULL AND starts_at>clock_timestamp() AND starts_at<=clock_timestamp()+interval '24 hours' FOR UPDATE SKIP LOCKED LOOP
  PERFORM notify_many(ARRAY(SELECT member_id FROM meeting_invites WHERE meeting_id=m.id AND response<>'declined'),'تذكير باجتماع خلال 24 ساعة: '||m.title,'meeting',m.id);
  UPDATE meetings SET reminded_at=clock_timestamp() WHERE id=m.id; reminders=reminders+1;
 END LOOP;
 DELETE FROM totp_enrollments WHERE expires_at<now(); DELETE FROM step_ups WHERE expires_at<now();
 DELETE FROM login_flows WHERE expires_at<now()-interval '1 day'; GET DIAGNOSTICS flows=ROW_COUNT;
 DELETE FROM sessions WHERE coalesce(revoked_at,expires_at)<now()-interval '30 days' OR expires_at<now()-interval '30 days'; GET DIAGNOSTICS sess=ROW_COUNT;
 DELETE FROM auth_limits WHERE window_start<now()-interval '2 days'; GET DIAGNOSTICS lim=ROW_COUNT;
 UPDATE imports SET status='failed',payload=NULL WHERE status='preview' AND expires_at<now();
 UPDATE identity_requests SET status='expired',verify_sid=NULL WHERE status IN ('verifying','pending') AND expires_at<now();
 RETURN jsonb_build_object('polls_closed',polls_closed,'reminders',reminders,'flows',flows,'sessions',sess,'limits',lim);
END $$;
CREATE FUNCTION claim_deliveries(max_jobs integer) RETURNS TABLE(id uuid, address text) LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 WITH due AS (SELECT j.id FROM delivery_jobs j WHERE setting_enabled('notifications.email') AND j.channel='email' AND j.attempts<5 AND
   ((j.status='pending' AND j.next_attempt_at<=now()) OR (j.status='processing' AND j.claimed_at<now()-interval '10 minutes')) ORDER BY j.next_attempt_at LIMIT least(max_jobs,50) FOR UPDATE SKIP LOCKED)
 UPDATE delivery_jobs j SET status='processing',claimed_at=now(),attempts=j.attempts+1 FROM due,notifications n,members m
  WHERE j.id=due.id AND n.id=j.notification_id AND m.id=n.member_id RETURNING j.id,coalesce(j.address_override,m.email) $$;
CREATE FUNCTION finish_delivery(jid uuid, ok boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 UPDATE delivery_jobs SET status=CASE WHEN ok THEN 'sent' WHEN attempts>=5 THEN 'failed' ELSE 'pending' END, sent_at=CASE WHEN ok THEN now() END,
  address_override=CASE WHEN ok THEN NULL ELSE address_override END, next_attempt_at=now()+(interval '1 minute'*power(4,attempts)) WHERE id=jid AND status='processing' $$;
-- Default PUBLIC execute is removed for everything; db/grants.sql grants the minimum.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA portal FROM PUBLIC;
