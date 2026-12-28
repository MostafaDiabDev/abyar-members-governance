-- Optional disclosure and calendar features. No approval, amount, rule or member data is seeded.
SET LOCAL search_path=portal,pg_catalog;
CREATE OR REPLACE FUNCTION guard_setting() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.key NOT IN ('policy.result_disclosure','policy.identity_recovery','notifications.email','policy.portfolio_disclosure','policy.calendar_export') THEN RAISE EXCEPTION 'unknown_setting' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(NEW.value->'enabled') IS DISTINCT FROM 'boolean' OR length(trim(coalesce(NEW.value->>'reference','')))=0 THEN
  RAISE EXCEPTION 'approval_reference_required' USING ERRCODE='23514'; END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
-- Explicit member-scoped approved snapshots, not a valuation or allocation engine.
-- The unused historical valuations/dividends tables are preserved without granting runtime access.
CREATE TABLE portfolio_disclosures (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 member_id uuid NOT NULL REFERENCES members(id),
 kind text NOT NULL CHECK(kind IN ('nominal','valuation','ownership','dividend')),
 effective_on date NOT NULL CHECK(effective_on BETWEEN DATE '1900-01-01' AND DATE '9999-12-31'),
 period_year integer CHECK(period_year BETWEEN 1900 AND 9999),
 amount numeric,
 withdrawn boolean NOT NULL DEFAULT false,
 reference text NOT NULL CHECK(length(trim(reference)) BETWEEN 1 AND 300),
 actor_id uuid NOT NULL REFERENCES members(id),
 supersedes_id uuid UNIQUE REFERENCES portfolio_disclosures(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((kind='dividend')=(period_year IS NOT NULL)),
 CHECK((withdrawn AND amount IS NULL AND supersedes_id IS NOT NULL) OR
       (NOT withdrawn AND amount IS NOT NULL AND amount BETWEEN 0 AND 99999999999999.9999
        AND scale(amount)<=CASE WHEN kind='dividend' THEN 2 ELSE 4 END
        AND (kind<>'ownership' OR amount<=100)))
);
CREATE INDEX portfolio_disclosures_member ON portfolio_disclosures(member_id,effective_on,kind);
CREATE UNIQUE INDEX portfolio_disclosures_root ON portfolio_disclosures(member_id,kind,effective_on,coalesce(period_year,0)) WHERE supersedes_id IS NULL;
ALTER TABLE portfolio_disclosures ENABLE ROW LEVEL SECURITY;
CREATE POLICY disclosure_read ON portfolio_disclosures FOR SELECT USING (
 (SELECT actor_admin()) OR (member_id=(SELECT actor_id()) AND (SELECT audience_allowed('all')) AND (SELECT setting_enabled('policy.portfolio_disclosure'))));
CREATE POLICY disclosure_insert ON portfolio_disclosures FOR INSERT WITH CHECK (
 (SELECT actor_admin()) AND actor_id=(SELECT actor_id()) AND (SELECT setting_enabled('policy.portfolio_disclosure')));
CREATE FUNCTION guard_disclosure() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE previous portfolio_disclosures%ROWTYPE;
BEGIN
 IF NEW.supersedes_id IS NOT NULL THEN
  SELECT * INTO previous FROM portfolio_disclosures WHERE id=NEW.supersedes_id;
  IF NOT FOUND OR previous.member_id<>NEW.member_id OR previous.kind<>NEW.kind OR previous.effective_on<>NEW.effective_on
     OR previous.period_year IS DISTINCT FROM NEW.period_year THEN
   RAISE EXCEPTION 'invalid_disclosure_revision' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disclosure_guard BEFORE INSERT ON portfolio_disclosures FOR EACH ROW EXECUTE FUNCTION guard_disclosure();
CREATE TRIGGER disclosure_immutable BEFORE UPDATE OR DELETE ON portfolio_disclosures FOR EACH ROW EXECUTE FUNCTION immutable_row();
