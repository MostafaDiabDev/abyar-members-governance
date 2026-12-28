-- Close the takeover review findings. Preserve applied migrations and historical records.
SET LOCAL search_path=portal,pg_catalog;

-- Tasks and their notices must not reveal a board-only source to ordinary members.
-- This helper returns a boolean only, with actor binding to avoid an unrestricted source oracle.
CREATE FUNCTION action_audience_allowed(rid uuid,mid uuid,who uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT m.status='active' AND
   CASE WHEN rid IS NOT NULL THEN EXISTS(SELECT 1 FROM resolutions r JOIN polls p ON p.id=r.poll_id
     WHERE r.id=rid AND (p.audience='all' OR m.is_board))
   WHEN mid IS NOT NULL THEN EXISTS(SELECT 1 FROM meetings g WHERE g.id=mid AND (g.audience='all' OR m.is_board))
   ELSE false END
 FROM members m WHERE m.id=who AND (actor_admin() OR who=actor_id())),false)
$$;
REVOKE EXECUTE ON FUNCTION action_audience_allowed(uuid,uuid,uuid) FROM PUBLIC;
DROP POLICY action_read ON action_items;
CREATE POLICY action_read ON action_items FOR SELECT USING (
 actor_admin() OR (assignee_id=actor_id() AND action_audience_allowed(resolution_id,meeting_id,assignee_id)));
DROP POLICY action_insert ON action_items;
CREATE POLICY action_insert ON action_items FOR INSERT WITH CHECK (
 actor_admin() AND created_by=actor_id() AND action_audience_allowed(resolution_id,meeting_id,assignee_id));
DROP POLICY action_update ON action_items;
CREATE POLICY action_update ON action_items FOR UPDATE USING (
 actor_admin() OR (assignee_id=actor_id() AND action_audience_allowed(resolution_id,meeting_id,assignee_id) AND status IN ('open','in_progress')))
 WITH CHECK (actor_admin() OR (assignee_id=actor_id() AND action_audience_allowed(resolution_id,meeting_id,assignee_id) AND status IN ('open','in_progress','done')));
DROP POLICY notification_read ON notifications;
CREATE POLICY notification_read ON notifications FOR SELECT USING (
 member_id=actor_id() AND audience_allowed('all') AND
 (source_type<>'action' OR EXISTS(SELECT 1 FROM action_items a WHERE a.id=source_id AND a.assignee_id=actor_id()
 AND action_audience_allowed(a.resolution_id,a.meeting_id,a.assignee_id))));
-- Existing outbox jobs may predate the rule. Suppress ineligible task deliveries, too.
CREATE OR REPLACE FUNCTION claim_deliveries(max_jobs integer) RETURNS TABLE(id uuid,address text)
LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 WITH due AS (SELECT j.id FROM delivery_jobs j JOIN notifications n ON n.id=j.notification_id
   JOIN members m ON m.id=n.member_id
   WHERE setting_enabled('notifications.email') AND j.channel='email' AND j.attempts<5 AND
   ((j.status='pending' AND j.next_attempt_at<=now()) OR (j.status='processing' AND j.claimed_at<now()-interval '10 minutes'))
   AND (n.source_type<>'action' OR (m.status='active' AND EXISTS(
     SELECT 1 FROM action_items a LEFT JOIN resolutions r ON r.id=a.resolution_id LEFT JOIN polls p ON p.id=r.poll_id
       LEFT JOIN meetings g ON g.id=a.meeting_id WHERE a.id=n.source_id AND a.assignee_id=m.id AND
       (coalesce(p.audience,g.audience)='all' OR (coalesce(p.audience,g.audience)='board' AND m.is_board)))))
   ORDER BY j.next_attempt_at LIMIT least(max_jobs,50) FOR UPDATE OF j SKIP LOCKED)
 UPDATE delivery_jobs j SET status='processing',claimed_at=now(),attempts=j.attempts+1 FROM due,notifications n,members m
  WHERE j.id=due.id AND n.id=j.notification_id AND m.id=n.member_id RETURNING j.id,coalesce(j.address_override,m.email)
$$;

-- Only publish_poll(), not the general document action, may publish minutes.
CREATE OR REPLACE FUNCTION guard_document() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'document_immutable' USING ERRCODE='23514'; END IF;
 IF is_runtime() AND OLD.category='minutes' AND NEW.status IS DISTINCT FROM OLD.status THEN
   RAISE EXCEPTION 'minutes_publish_via_poll' USING ERRCODE='23514';
 END IF;
 IF NEW.status='archived' AND OLD.status<>'archived' AND (OLD.category='minutes' OR EXISTS(
   SELECT 1 FROM document_versions v WHERE v.document_id=OLD.id AND
     (EXISTS(SELECT 1 FROM poll_documents x WHERE x.document_version_id=v.id) OR EXISTS(SELECT 1 FROM meeting_documents x WHERE x.document_version_id=v.id))))
 THEN RAISE EXCEPTION 'document_in_use' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION guard_document_version() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'scan_status'-'published_at') IS DISTINCT FROM (to_jsonb(OLD)-'scan_status'-'published_at')
    OR (OLD.scan_status<>'pending' AND NEW.scan_status<>OLD.scan_status) OR (OLD.published_at IS NOT NULL AND NEW.published_at IS DISTINCT FROM OLD.published_at)
 THEN RAISE EXCEPTION 'document_version_immutable' USING ERRCODE='23514'; END IF;
 IF is_runtime() AND NEW.published_at IS DISTINCT FROM OLD.published_at AND EXISTS(
   SELECT 1 FROM documents WHERE id=OLD.document_id AND category='minutes')
 THEN RAISE EXCEPTION 'minutes_publish_via_poll' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- Avoid exposing the state of an inaccessible minutes version even through the definer helper.
CREATE OR REPLACE FUNCTION minute_version_state(vid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
 SELECT CASE WHEN actor_admin() OR EXISTS(
  SELECT 1 FROM minute_versions mv JOIN document_versions v ON v.id=mv.document_version_id JOIN documents d ON d.id=v.document_id
  WHERE mv.id=vid AND v.published_at IS NOT NULL AND v.scan_status='clean' AND d.status='published'
    AND audience_allowed(d.scope)) THEN coalesce((SELECT CASE WHEN p.status='published' THEN 'voting'
    WHEN c.poll_id IS NOT NULL THEN r.snapshot->>'outcome' WHEN actor_admin() THEN 'awaiting_certification' ELSE 'voting' END
    FROM polls p LEFT JOIN results r ON r.poll_id=p.id LEFT JOIN result_certifications c ON c.poll_id=p.id
    WHERE p.minute_version_id=vid AND p.status IN ('published','closed') ORDER BY p.published_at DESC LIMIT 1),'draft')
 ELSE null END
$$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA portal FROM PUBLIC;
