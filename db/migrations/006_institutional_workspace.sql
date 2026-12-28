-- Phase 2 administrative workspace. No decisions, records, providers or data are seeded.
SET LOCAL search_path=portal,pg_catalog;
CREATE OR REPLACE FUNCTION guard_setting() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.key NOT IN ('policy.result_disclosure','policy.identity_recovery','notifications.email','policy.portfolio_disclosure','policy.calendar_export','policy.institutional_workspace') THEN RAISE EXCEPTION 'unknown_setting' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(NEW.value->'enabled') IS DISTINCT FROM 'boolean' OR length(trim(coalesce(NEW.value->>'reference','')))=0 THEN
  RAISE EXCEPTION 'approval_reference_required' USING ERRCODE='23514'; END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TABLE institutional_spaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('project','investment','committee','goal')),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 3 AND 200),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=3000),
 audience text NOT NULL DEFAULT 'admin' CHECK(audience IN ('admin','board')),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','completed','archived')),
 starts_on date, due_on date,
 progress integer NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 100),
 owner_id uuid REFERENCES members(id),
 budget_sar numeric, cost_sar numeric, revenue_sar numeric,
 reference text NOT NULL CHECK(length(trim(reference)) BETWEEN 3 AND 300),
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 CHECK(starts_on IS NULL OR due_on IS NULL OR starts_on<=due_on),
 CHECK(kind IN ('project','investment') OR (budget_sar IS NULL AND cost_sar IS NULL AND revenue_sar IS NULL)),
 CHECK(budget_sar IS NULL OR (budget_sar BETWEEN 0 AND 9999999999999999.99 AND scale(budget_sar)<=2)),
 CHECK(cost_sar IS NULL OR (cost_sar BETWEEN 0 AND 9999999999999999.99 AND scale(cost_sar)<=2)),
 CHECK(revenue_sar IS NULL OR (revenue_sar BETWEEN 0 AND 9999999999999999.99 AND scale(revenue_sar)<=2))
);
CREATE TABLE institutional_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 space_id uuid NOT NULL REFERENCES institutional_spaces(id),
 kind text NOT NULL CHECK(kind IN ('task','milestone','contract','risk','metric')),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 3 AND 200),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=3000),
 audience text NOT NULL DEFAULT 'admin' CHECK(audience IN ('admin','board')),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','done','archived')),
 due_on date,
 assignee_id uuid REFERENCES members(id),
 severity text CHECK(severity IN ('low','medium','high')),
 contract_amount numeric CHECK(contract_amount IS NULL OR (contract_amount BETWEEN 0 AND 9999999999999999.99 AND scale(contract_amount)<=2)),
 metric_target numeric CHECK(metric_target IS NULL OR (metric_target BETWEEN -99999999999999.9999 AND 99999999999999.9999 AND scale(metric_target)<=4)),
 metric_actual numeric CHECK(metric_actual IS NULL OR (metric_actual BETWEEN -99999999999999.9999 AND 99999999999999.9999 AND scale(metric_actual)<=4)),
 metric_unit text CHECK(metric_unit IS NULL OR length(trim(metric_unit)) BETWEEN 1 AND 40),
 document_version_id uuid REFERENCES document_versions(id),
 reference text NOT NULL CHECK(length(trim(reference)) BETWEEN 3 AND 300),
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 CHECK((kind='risk')=(severity IS NOT NULL)),
 CHECK(kind='contract' OR contract_amount IS NULL),
 CHECK((kind='metric' AND metric_unit IS NOT NULL AND metric_target IS NOT NULL) OR (kind<>'metric' AND metric_target IS NULL AND metric_actual IS NULL AND metric_unit IS NULL))
);
CREATE INDEX institutional_items_space ON institutional_items(space_id,kind,status,due_on);
CREATE TABLE institutional_seats (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), space_id uuid NOT NULL REFERENCES institutional_spaces(id),
 member_id uuid NOT NULL REFERENCES members(id), responsibility text NOT NULL CHECK(length(trim(responsibility)) BETWEEN 2 AND 100),
 active boolean NOT NULL DEFAULT true, created_by uuid NOT NULL REFERENCES members(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(space_id,member_id)
);
CREATE TABLE institutional_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, space_id uuid NOT NULL REFERENCES institutional_spaces(id),
 entity_type text NOT NULL, entity_id uuid NOT NULL, actor_id uuid REFERENCES members(id), action text NOT NULL,
 before_record jsonb, after_record jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX institutional_history_space ON institutional_history(space_id,id DESC);
ALTER TABLE institutional_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutional_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY institutional_space_read ON institutional_spaces FOR SELECT USING ((SELECT actor_admin()) OR ((SELECT actor_board()) AND (SELECT setting_enabled('policy.institutional_workspace')) AND audience='board' AND status IN ('active','completed')));
CREATE POLICY institutional_space_insert ON institutional_spaces FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));
CREATE POLICY institutional_space_update ON institutional_spaces FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE POLICY institutional_item_read ON institutional_items FOR SELECT USING ((SELECT actor_admin()) OR ((SELECT actor_board()) AND audience='board' AND status<>'archived' AND EXISTS(SELECT 1 FROM institutional_spaces s WHERE s.id=space_id)));
CREATE POLICY institutional_item_insert ON institutional_items FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));
CREATE POLICY institutional_item_update ON institutional_items FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE POLICY institutional_seat_read ON institutional_seats FOR SELECT USING ((SELECT actor_admin()) OR ((SELECT actor_board()) AND active AND EXISTS(SELECT 1 FROM institutional_spaces s WHERE s.id=space_id)));
CREATE POLICY institutional_seat_insert ON institutional_seats FOR INSERT WITH CHECK ((SELECT actor_admin()) AND created_by=(SELECT actor_id()));
CREATE POLICY institutional_seat_update ON institutional_seats FOR UPDATE USING ((SELECT actor_admin())) WITH CHECK ((SELECT actor_admin()));
CREATE POLICY institutional_history_read ON institutional_history FOR SELECT USING ((SELECT actor_admin()));
-- Check role/scope invariants and bump revision on every change. Admin manages the records; board status changes use the narrow function below.
CREATE FUNCTION guard_institutional_record() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE parent institutional_spaces%ROWTYPE; who uuid; needs_board boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.id<>OLD.id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514'; END IF;
  NEW.revision=OLD.revision+1;NEW.updated_at=clock_timestamp();
 ELSE
  NEW.revision=1;NEW.created_at=clock_timestamp();NEW.updated_at=NEW.created_at;
 END IF;
 IF TG_TABLE_NAME='institutional_spaces' THEN
  IF TG_OP='UPDATE' AND NEW.kind<>OLD.kind THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514'; END IF;
  IF NEW.audience='board' AND NEW.status IN ('active','completed') AND (TG_OP='INSERT' OR OLD.audience<>'board' OR OLD.status NOT IN ('active','completed')) AND NOT setting_enabled('policy.institutional_workspace') THEN RAISE EXCEPTION 'policy_disabled' USING ERRCODE='42501';END IF;
  who=NEW.owner_id;needs_board=who IS NOT NULL AND (TG_OP='INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id);
 ELSE
  SELECT * INTO parent FROM institutional_spaces WHERE id=NEW.space_id FOR NO KEY UPDATE;
  IF NOT FOUND OR parent.status='archived' THEN RAISE EXCEPTION 'institutional_archived' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND NEW.space_id<>OLD.space_id THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514';END IF;
  IF TG_TABLE_NAME='institutional_items' THEN
   IF NOT actor_admin() AND TG_OP='UPDATE' AND (NOT actor_board() OR NOT setting_enabled('policy.institutional_workspace') OR parent.status<>'active' OR parent.audience<>'board' OR OLD.kind<>'task' OR OLD.audience<>'board' OR OLD.assignee_id IS DISTINCT FROM actor_id()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
   IF TG_OP='UPDATE' AND NEW.kind<>OLD.kind THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514';END IF;
   IF NEW.audience='board' AND (TG_OP='INSERT' OR OLD.audience<>'board') AND NOT setting_enabled('policy.institutional_workspace') THEN RAISE EXCEPTION 'policy_disabled' USING ERRCODE='42501';END IF;
   IF NEW.document_version_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.document_version_id IS DISTINCT FROM OLD.document_version_id) AND NOT EXISTS(
    SELECT 1 FROM document_versions v JOIN documents d ON d.id=v.document_id
     WHERE v.id=NEW.document_version_id AND d.scope IN ('all','board') AND d.status='published' AND v.scan_status='clean' AND v.published_at IS NOT NULL
   ) THEN RAISE EXCEPTION 'document_not_ready' USING ERRCODE='23514';END IF;
   who=NEW.assignee_id;needs_board=who IS NOT NULL AND (TG_OP='INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id);
  ELSE
   IF parent.kind<>'committee' THEN RAISE EXCEPTION 'institutional_committee_only' USING ERRCODE='23514';END IF;
   IF TG_OP='UPDATE' AND NEW.member_id<>OLD.member_id THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514';END IF;
   who=NEW.member_id;needs_board=NEW.active AND (TG_OP='INSERT' OR NOT OLD.active);
  END IF;
 END IF;
 IF needs_board AND NOT EXISTS(SELECT 1 FROM members WHERE id=who AND status='active' AND is_board) THEN RAISE EXCEPTION 'institutional_board_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER institutional_space_guard BEFORE INSERT OR UPDATE ON institutional_spaces FOR EACH ROW EXECUTE FUNCTION guard_institutional_record();
CREATE TRIGGER institutional_item_guard BEFORE INSERT OR UPDATE ON institutional_items FOR EACH ROW EXECUTE FUNCTION guard_institutional_record();
CREATE TRIGGER institutional_seat_guard BEFORE INSERT OR UPDATE ON institutional_seats FOR EACH ROW EXECUTE FUNCTION guard_institutional_record();
-- Immutable full history; only the owner-defined trigger can insert it. No automatic notifications with private content.
CREATE FUNCTION institutional_record_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE sid uuid; action_name text; prior jsonb;
BEGIN
 sid=CASE WHEN TG_TABLE_NAME='institutional_spaces' THEN NEW.id ELSE (to_jsonb(NEW)->>'space_id')::uuid END;
 action_name=CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'updated' END;
 prior=CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
 INSERT INTO institutional_history(space_id,entity_type,entity_id,actor_id,action,before_record,after_record)
 VALUES(sid,TG_TABLE_NAME,NEW.id,actor_id(),action_name,prior,to_jsonb(NEW));
 INSERT INTO audit_events(actor_id,action,entity_type,entity_id,details)
 VALUES(actor_id(),'institutional.'||action_name,TG_TABLE_NAME,NEW.id::text,jsonb_build_object('space',sid,'revision',NEW.revision));
 RETURN NEW;
END $$;
CREATE TRIGGER institutional_space_history AFTER INSERT OR UPDATE ON institutional_spaces FOR EACH ROW EXECUTE FUNCTION institutional_record_history();
CREATE TRIGGER institutional_item_history AFTER INSERT OR UPDATE ON institutional_items FOR EACH ROW EXECUTE FUNCTION institutional_record_history();
CREATE TRIGGER institutional_seat_history AFTER INSERT OR UPDATE ON institutional_seats FOR EACH ROW EXECUTE FUNCTION institutional_record_history();
CREATE TRIGGER institutional_history_immutable BEFORE UPDATE OR DELETE ON institutional_history FOR EACH ROW EXECUTE FUNCTION immutable_row();
-- Board assignee may only progress their own shared task, never modify authority, content, money, or another person's task.
CREATE FUNCTION progress_institutional_task(tid uuid, rev integer, next_status text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE found_id uuid;
BEGIN
 IF NOT actor_board() OR NOT setting_enabled('policy.institutional_workspace') OR next_status NOT IN ('in_progress','done') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE institutional_items i SET status=next_status FROM institutional_spaces s
 WHERE i.id=tid AND i.space_id=s.id AND i.assignee_id=actor_id() AND i.kind='task' AND i.audience='board'
  AND s.audience='board' AND s.status='active' AND i.status IN ('open','in_progress') AND i.status<>next_status AND i.revision=rev
 RETURNING i.id INTO found_id;
 IF found_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE='23514'; END IF;
 RETURN found_id;
END $$;
