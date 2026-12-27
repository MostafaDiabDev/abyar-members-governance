-- PostgreSQL 16+; private schema, never expose via public Data API.
CREATE SCHEMA portal;
REVOKE ALL ON SCHEMA portal FROM PUBLIC;
SET LOCAL search_path = portal, pg_catalog;
CREATE TABLE members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 member_no text NOT NULL UNIQUE,
 name text NOT NULL CHECK (length(trim(name))>0),
 phone text NOT NULL UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
 email text NOT NULL UNIQUE CHECK (email=lower(email)),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
 is_board boolean NOT NULL DEFAULT false,
 is_admin boolean NOT NULL DEFAULT false CHECK(NOT is_admin OR is_board),
 auth_version integer NOT NULL DEFAULT 1 CHECK(auth_version>0),
 joined_at timestamptz NOT NULL DEFAULT now(),
 totp_secret text, totp_last_step bigint,
 CHECK((totp_secret IS NULL AND totp_last_step IS NULL) OR (totp_secret IS NOT NULL AND totp_last_step IS NOT NULL))
);
CREATE UNIQUE INDEX only_one_admin ON members(is_admin) WHERE is_admin;
CREATE TABLE login_flows (
 token_hash text PRIMARY KEY, member_id uuid REFERENCES members(id),
 auth_version integer, stage text NOT NULL CHECK(stage IN ('phone','email','totp','complete','locked')),
 phone_sid text, email_sid text, attempts integer NOT NULL DEFAULT 0,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_flows_member ON login_flows(member_id);
CREATE TABLE sessions (
 token_hash text PRIMARY KEY, member_id uuid NOT NULL REFERENCES members(id),
 auth_version integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 last_seen timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 verified_totp boolean NOT NULL DEFAULT false, revoked_at timestamptz
);
CREATE INDEX sessions_member ON sessions(member_id);
CREATE TABLE auth_limits (bucket text PRIMARY KEY, window_start timestamptz NOT NULL, hits integer NOT NULL CHECK(hits>0));
CREATE TABLE totp_enrollments (
 member_id uuid PRIMARY KEY REFERENCES members(id), session_hash text NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
 encrypted_secret text NOT NULL, expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0
);
CREATE TABLE audit_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES members(id),
 action text NOT NULL, entity_type text NOT NULL, entity_id text,
 details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE share_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 quantity_delta bigint NOT NULL CHECK(quantity_delta<>0), amount_sar numeric(18,2) NOT NULL,
 effective_at timestamptz NOT NULL, reason text NOT NULL, reference text NOT NULL,
 actor_id uuid NOT NULL REFERENCES members(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE valuations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), per_share_sar numeric(18,4) NOT NULL CHECK(per_share_sar>=0),
 effective_at timestamptz NOT NULL UNIQUE, reference text NOT NULL, actor_id uuid NOT NULL REFERENCES members(id)
);
CREATE TABLE dividends (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 year integer NOT NULL, amount_sar numeric(18,2) NOT NULL CHECK(amount_sar>=0), reference text NOT NULL
);
CREATE TABLE documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, scope text NOT NULL CHECK(scope IN ('all','board','private')),
 owner_id uuid REFERENCES members(id), status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 CHECK((scope='private')=(owner_id IS NOT NULL))
);
CREATE TABLE document_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES documents(id),
 version integer NOT NULL CHECK(version>0), storage_key text NOT NULL UNIQUE, sha256 text NOT NULL,
 mime text NOT NULL, bytes bigint NOT NULL CHECK(bytes>0), UNIQUE(document_id,version)
);
CREATE TABLE meetings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, audience text NOT NULL CHECK(audience IN ('all','board')),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at), location text,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','held','cancelled')),
 created_by uuid NOT NULL REFERENCES members(id)
);
CREATE TABLE agenda_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), meeting_id uuid NOT NULL REFERENCES meetings(id), position integer NOT NULL,
 title text NOT NULL, UNIQUE(meeting_id,position)
);
CREATE TABLE meeting_invites (
 meeting_id uuid REFERENCES meetings(id), member_id uuid REFERENCES members(id),
 response text NOT NULL DEFAULT 'pending' CHECK(response IN ('pending','accepted','declined')),
 response_at timestamptz, PRIMARY KEY(meeting_id,member_id)
);
CREATE TABLE attendance (
 meeting_id uuid, member_id uuid, present boolean NOT NULL, marked_by uuid NOT NULL REFERENCES members(id),
 PRIMARY KEY(meeting_id,member_id), FOREIGN KEY(meeting_id,member_id) REFERENCES meeting_invites(meeting_id,member_id)
);
CREATE TABLE minutes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), meeting_id uuid NOT NULL UNIQUE REFERENCES meetings(id)
);
CREATE TABLE minute_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), minute_id uuid NOT NULL REFERENCES minutes(id),
 version integer NOT NULL CHECK(version>0), document_version_id uuid NOT NULL REFERENCES document_versions(id),
 UNIQUE(minute_id,version)
);
CREATE TABLE voting_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), label text NOT NULL,
 quorum_numerator integer NOT NULL CHECK(quorum_numerator>0), quorum_denominator integer NOT NULL CHECK(quorum_denominator>=quorum_numerator),
 abstention_counts_for_quorum boolean NOT NULL, approval_reference text NOT NULL CHECK(length(trim(approval_reference))>0),
 approved_at timestamptz NOT NULL, created_by uuid NOT NULL REFERENCES members(id)
);
CREATE TABLE polls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, description text NOT NULL DEFAULT '',
 kind text NOT NULL CHECK(kind IN ('survey','decision','minutes_approval')),
 audience text NOT NULL CHECK(audience IN ('all','board')),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','cancelled','closed')),
 opens_at timestamptz NOT NULL, closes_at timestamptz NOT NULL CHECK(closes_at>opens_at),
 rule_id uuid REFERENCES voting_rules(id), minute_version_id uuid REFERENCES minute_versions(id),
 created_by uuid NOT NULL REFERENCES members(id), cancellation_reason text,
 CHECK((kind='survey' AND rule_id IS NULL) OR (kind<>'survey' AND rule_id IS NOT NULL)),
 CHECK((kind='minutes_approval')=(minute_version_id IS NOT NULL)),
 CHECK(status<>'cancelled' OR length(trim(cancellation_reason))>0)
);
CREATE TABLE poll_options (
 poll_id uuid REFERENCES polls(id), id uuid DEFAULT gen_random_uuid(), label text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('custom','yes','no','abstain')), PRIMARY KEY(poll_id,id)
);
CREATE UNIQUE INDEX unique_formal_option ON poll_options(poll_id,kind) WHERE kind<>'custom';
CREATE TABLE eligible_voters (
 poll_id uuid REFERENCES polls(id), member_id uuid REFERENCES members(id), PRIMARY KEY(poll_id,member_id)
);
CREATE TABLE votes (
 poll_id uuid, member_id uuid, option_id uuid NOT NULL,
 cast_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(poll_id,member_id),
 FOREIGN KEY(poll_id,member_id) REFERENCES eligible_voters(poll_id,member_id),
 FOREIGN KEY(poll_id,option_id) REFERENCES poll_options(poll_id,id)
);
CREATE TABLE results (
 poll_id uuid PRIMARY KEY REFERENCES polls(id), snapshot jsonb NOT NULL,
 calculation_version text NOT NULL, closed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE resolutions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), poll_id uuid NOT NULL UNIQUE REFERENCES results(poll_id),
 title text NOT NULL, status text NOT NULL CHECK(status IN ('pending','in_progress','completed','archived'))
);
CREATE TABLE news (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, body text NOT NULL,
 audience text NOT NULL CHECK(audience IN ('all','board')), published_at timestamptz
);
CREATE TABLE notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 title text NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE delivery_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), notification_id uuid NOT NULL REFERENCES notifications(id),
 channel text NOT NULL CHECK(channel IN ('email','in_app')), dedupe_key text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','failed')), attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE imports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL REFERENCES members(id), status text NOT NULL CHECK(status IN ('preview','committed','failed')),
 row_count integer NOT NULL CHECK(row_count>=0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE support_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 kind text NOT NULL, status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE settings (
 key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
-- Guard ballot write at database layer (serialized with close/publish). No updates/deletes.
CREATE FUNCTION guard_vote() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog AS $$
DECLARE p polls%ROWTYPE;
BEGIN
 IF nullif(current_setting('portal.actor_id',true),'') IS DISTINCT FROM NEW.member_id::text THEN RAISE EXCEPTION 'actor mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM polls WHERE id=NEW.poll_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'published' OR clock_timestamp()<p.opens_at OR clock_timestamp()>=p.closes_at THEN
   RAISE EXCEPTION 'poll_not_open' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM members m WHERE m.id=NEW.member_id AND m.status='active' AND (p.audience='all' OR m.is_board)) THEN
   RAISE EXCEPTION 'member_ineligible' USING ERRCODE='23514';
 END IF;
 NEW.cast_at=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER vote_guard BEFORE INSERT ON votes FOR EACH ROW EXECUTE FUNCTION guard_vote();
CREATE FUNCTION immutable_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable record'; END $$;
CREATE TRIGGER votes_immutable BEFORE UPDATE OR DELETE ON votes FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER rules_immutable BEFORE UPDATE OR DELETE ON voting_rules FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER results_immutable BEFORE UPDATE OR DELETE ON results FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER shares_immutable BEFORE UPDATE OR DELETE ON share_entries FOR EACH ROW EXECUTE FUNCTION immutable_row();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION immutable_row();
-- Immutable published poll content; status can transition only to closed/cancelled.
CREATE FUNCTION guard_poll() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status<>'draft' THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'published poll cannot be deleted'; END IF;
  IF (to_jsonb(NEW)-'status'-'cancellation_reason') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'cancellation_reason')
     OR OLD.status IN ('closed','cancelled') OR NEW.status NOT IN ('closed','cancelled') THEN RAISE EXCEPTION 'published poll immutable'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER poll_guard BEFORE UPDATE OR DELETE ON polls FOR EACH ROW EXECUTE FUNCTION guard_poll();
CREATE FUNCTION guard_poll_children() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog AS $$
DECLARE pid uuid; state text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.poll_id<>OLD.poll_id THEN RAISE EXCEPTION 'poll cannot change'; END IF;
 IF TG_OP='INSERT' THEN pid=NEW.poll_id; ELSE pid=OLD.poll_id; END IF;
 SELECT status INTO state FROM polls WHERE id=pid FOR UPDATE;
 IF state IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'published poll children immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER poll_options_guard BEFORE INSERT OR UPDATE OR DELETE ON poll_options FOR EACH ROW EXECUTE FUNCTION guard_poll_children();
CREATE TRIGGER eligible_guard BEFORE INSERT OR UPDATE OR DELETE ON eligible_voters FOR EACH ROW EXECUTE FUNCTION guard_poll_children();
-- No direct public grants. Runtime grant script grants only specific operations.
-- Defense in depth for domain reads. The server sets the actor only after validating a live session.
CREATE FUNCTION actor_id() RETURNS uuid LANGUAGE sql STABLE SET search_path=portal,pg_catalog
AS $$ SELECT nullif(current_setting('portal.actor_id',true),'')::uuid $$;
CREATE FUNCTION actor_admin() RETURNS boolean LANGUAGE sql STABLE SET search_path=portal,pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM members WHERE id=actor_id() AND status='active' AND is_admin AND is_board) $$;
CREATE FUNCTION audience_allowed(scope text) RETURNS boolean LANGUAGE sql STABLE SET search_path=portal,pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM members WHERE id=actor_id() AND status='active' AND (scope='all' OR (scope='board' AND is_board))) $$;
ALTER TABLE polls ENABLE ROW LEVEL SECURITY;
CREATE POLICY poll_read ON polls FOR SELECT USING(actor_admin() OR (status IN ('published','closed') AND audience_allowed(audience)));
ALTER TABLE poll_options ENABLE ROW LEVEL SECURITY;
CREATE POLICY option_read ON poll_options FOR SELECT USING(EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id));
ALTER TABLE eligible_voters ENABLE ROW LEVEL SECURITY;
CREATE POLICY eligible_read ON eligible_voters FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id)));
ALTER TABLE votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY vote_read ON votes FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND EXISTS(SELECT 1 FROM polls p WHERE p.id=poll_id)));
CREATE POLICY vote_insert ON votes FOR INSERT WITH CHECK(member_id=actor_id() AND EXISTS(SELECT 1 FROM eligible_voters e WHERE e.poll_id=votes.poll_id AND e.member_id=votes.member_id));
ALTER TABLE share_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY share_read ON share_entries FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND audience_allowed('all')));
ALTER TABLE dividends ENABLE ROW LEVEL SECURITY;
CREATE POLICY dividend_read ON dividends FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND audience_allowed('all')));
ALTER TABLE results ENABLE ROW LEVEL SECURITY;
CREATE POLICY result_read ON results FOR SELECT USING(actor_admin());
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY document_read ON documents FOR SELECT USING(actor_admin() OR (status='published' AND (audience_allowed(scope) OR (scope='private' AND owner_id=actor_id() AND audience_allowed('all')))));
ALTER TABLE document_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY document_version_read ON document_versions FOR SELECT USING(EXISTS(SELECT 1 FROM documents d WHERE d.id=document_id));
ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY meeting_read ON meetings FOR SELECT USING(actor_admin() OR (status IN ('scheduled','held') AND audience_allowed(audience) AND EXISTS(SELECT 1 FROM meeting_invites i WHERE i.meeting_id=id AND i.member_id=actor_id())));
ALTER TABLE meeting_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY invite_read ON meeting_invites FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND audience_allowed('all')));
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_read ON attendance FOR SELECT USING(actor_admin() OR (member_id=actor_id() AND EXISTS(SELECT 1 FROM meetings m WHERE m.id=meeting_id)));
ALTER TABLE agenda_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY agenda_read ON agenda_items FOR SELECT USING(EXISTS(SELECT 1 FROM meetings m WHERE m.id=meeting_id));
ALTER TABLE minutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY minutes_read ON minutes FOR SELECT USING(actor_admin());
ALTER TABLE minute_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY minutes_version_read ON minute_versions FOR SELECT USING(actor_admin());
ALTER TABLE resolutions ENABLE ROW LEVEL SECURITY;
CREATE POLICY resolution_read ON resolutions FOR SELECT USING(actor_admin());
ALTER TABLE news ENABLE ROW LEVEL SECURITY;
CREATE POLICY news_read ON news FOR SELECT USING(actor_admin() OR (published_at<=now() AND audience_allowed(audience)));
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_read ON notifications FOR SELECT USING(member_id=actor_id() AND audience_allowed('all'));
-- Vote trigger must lock the poll without granting the runtime role arbitrary poll update privileges.
-- Private definer is restricted to a trigger with explicit actor/self and eligibility checks.
ALTER FUNCTION guard_vote() SECURITY DEFINER;
REVOKE EXECUTE ON FUNCTION guard_vote() FROM PUBLIC;
