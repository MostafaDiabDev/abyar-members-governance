SET LOCAL search_path = portal, pg_catalog;
-- Technical operator shares the credential infrastructure, not membership or governance.
ALTER TABLE members ALTER COLUMN member_no DROP NOT NULL, ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE members DROP CONSTRAINT members_status_check;
ALTER TABLE members ADD CONSTRAINT members_status_check CHECK(status IN ('active','disabled','technical','technical_disabled'));
ALTER TABLE members ADD CONSTRAINT technical_identity_shape CHECK (
 (status IN ('technical','technical_disabled') AND member_no IS NULL AND phone IS NULL AND NOT is_board AND NOT is_admin AND username IS NOT NULL)
 OR (status IN ('active','disabled') AND member_no IS NOT NULL AND phone IS NOT NULL)
);
CREATE UNIQUE INDEX only_one_technical_operator ON members ((true)) WHERE status IN ('technical','technical_disabled');
-- Prevent any conversion, membership editing or factor removal of the technical identity by a web administrator.
CREATE FUNCTION guard_technical_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status IN ('technical','technical_disabled') AND is_runtime() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 IF (OLD.status IN ('technical','technical_disabled')) <> (NEW.status IN ('technical','technical_disabled')) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF OLD.status IN ('technical','technical_disabled') AND is_runtime() THEN
  IF OLD.id IS DISTINCT FROM actor_id() OR
   (NEW.name,NEW.status,NEW.email,NEW.joined_at,NEW.member_no,NEW.phone,NEW.is_board,NEW.is_admin) IS DISTINCT FROM
   (OLD.name,OLD.status,OLD.email,OLD.joined_at,OLD.member_no,OLD.phone,OLD.is_board,OLD.is_admin)
  THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER members_technical_guard BEFORE INSERT OR UPDATE ON members FOR EACH ROW EXECUTE FUNCTION guard_technical_identity();
-- Credential rotation continues to require the session or proven temporary flow actor.
CREATE OR REPLACE FUNCTION rotate_login_credentials(subject uuid, login_name text, digest text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE version integer;
BEGIN
 IF actor_id() IS DISTINCT FROM subject THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE members SET username=login_name,password_hash=digest,password_temp_expires_at=NULL,auth_version=auth_version+1
 WHERE id=subject AND status IN ('active','technical') AND password_hash IS NOT NULL RETURNING auth_version INTO version;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE sessions SET revoked_at=now() WHERE member_id=subject AND revoked_at IS NULL;
 UPDATE login_flows SET stage='locked' WHERE member_id=subject AND stage NOT IN ('complete','locked');
 RETURN version;
END $$;
-- One-time setup only. There is no transfer, reset, impersonation or governance authority.
CREATE FUNCTION create_initial_director(no text, full_name text, mobile text, contact text, joined date, login_name text, digest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM members WHERE id=actor_id() AND status='technical' AND totp_secret IS NOT NULL)
 THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM members WHERE status IN ('active','disabled')) THEN RAISE EXCEPTION 'director_setup_closed' USING ERRCODE='23514'; END IF;
 INSERT INTO members(member_no,name,phone,email,joined_at,is_board,is_admin,username,password_hash,password_temp_expires_at)
 VALUES(no,full_name,mobile,contact,joined,true,true,login_name,digest,now()+interval '7 days') RETURNING id INTO result;
 INSERT INTO audit_events(actor_id,action,entity_type,entity_id) VALUES(actor_id(),'technical.director_created','member',result::text);
 RETURN result;
END $$;
-- Technical account email is a contact only and never eligible for OTP login. No member contact changes here.
CREATE FUNCTION technical_change_email(contact text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE subject uuid=actor_id();
BEGIN
 UPDATE members SET email=contact,auth_version=auth_version+1 WHERE id=subject AND status='technical' AND email<>contact;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE sessions SET revoked_at=now() WHERE member_id=subject AND revoked_at IS NULL;
 UPDATE login_flows SET stage='locked' WHERE member_id=subject AND stage NOT IN ('complete','locked');
 INSERT INTO audit_events(actor_id,action,entity_type,entity_id) VALUES(subject,'technical.contact_changed','account',subject::text);
 RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION guard_technical_identity(),create_initial_director(text,text,text,text,date,text,text),technical_change_email(text) FROM PUBLIC;
-- A technical identifier must never be referenced as a company member, even via a guessed UUID.
CREATE FUNCTION require_governance_member() RETURNS trigger LANGUAGE plpgsql SET search_path=portal,pg_catalog,pg_temp AS $$
DECLARE candidate uuid;
BEGIN
 candidate := (to_jsonb(NEW)->>TG_ARGV[0])::uuid;
 IF candidate IS NOT NULL AND EXISTS(SELECT 1 FROM members WHERE id=candidate AND status IN ('technical','technical_disabled'))
 THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER technical_no_ledger BEFORE INSERT OR UPDATE ON share_entries FOR EACH ROW EXECUTE FUNCTION require_governance_member('member_id');
CREATE TRIGGER technical_no_disclosure BEFORE INSERT OR UPDATE ON portfolio_disclosures FOR EACH ROW EXECUTE FUNCTION require_governance_member('member_id');
CREATE TRIGGER technical_no_document BEFORE INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION require_governance_member('owner_id');
CREATE TRIGGER technical_no_electorate BEFORE INSERT OR UPDATE ON eligible_voters FOR EACH ROW EXECUTE FUNCTION require_governance_member('member_id');
CREATE TRIGGER technical_no_invites BEFORE INSERT OR UPDATE ON meeting_invites FOR EACH ROW EXECUTE FUNCTION require_governance_member('member_id');
CREATE TRIGGER technical_no_identity_subject BEFORE INSERT OR UPDATE ON identity_requests FOR EACH ROW EXECUTE FUNCTION require_governance_member('subject_id');
REVOKE EXECUTE ON FUNCTION require_governance_member() FROM PUBLIC;
