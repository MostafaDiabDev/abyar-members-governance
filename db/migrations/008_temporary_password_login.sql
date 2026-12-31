SET LOCAL search_path = portal, pg_catalog;
-- Existing rows remain OTP-only until credentials are explicitly issued.
ALTER TABLE members ADD COLUMN username text, ADD COLUMN password_hash text, ADD COLUMN password_temp_expires_at timestamptz;
ALTER TABLE members ADD CONSTRAINT members_username_key UNIQUE(username);
ALTER TABLE members ADD CONSTRAINT members_password_credentials CHECK (
 (username IS NULL AND password_hash IS NULL AND password_temp_expires_at IS NULL) OR
 (username IS NOT NULL AND username ~ '^[a-z0-9][a-z0-9_.-]{2,39}$' AND password_hash IS NOT NULL AND
 password_hash ~ '^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{128}$')
);
ALTER TABLE sessions ADD COLUMN auth_method text NOT NULL DEFAULT 'otp' CHECK(auth_method IN ('otp','password'));
ALTER TABLE login_flows ADD COLUMN auth_method text NOT NULL DEFAULT 'otp' CHECK(auth_method IN ('otp','password'));
ALTER TABLE login_flows DROP CONSTRAINT login_flows_stage_check;
ALTER TABLE login_flows ADD CONSTRAINT login_flows_stage_check CHECK(stage IN ('phone','email','totp','password_change','complete','locked'));
ALTER TABLE login_flows DROP CONSTRAINT login_flow_phone_proof_order;
ALTER TABLE login_flows ADD CONSTRAINT login_flow_phone_proof_order CHECK (
 (auth_method='otp' AND stage<>'password_change' AND
  (stage NOT IN ('phone','totp') OR (email_sid IS NOT NULL AND (stage<>'totp' OR (phone_channel IS NOT NULL AND phone_sid IS NOT NULL))))) OR
 (auth_method='password' AND stage IN ('totp','password_change','complete','locked') AND phone_sid IS NULL AND email_sid IS NULL AND phone_channel IS NULL)
);
-- Only admin may issue initial credentials for an existing member without credentials.
-- No administrator reset of a personalized password from the web application.
CREATE FUNCTION issue_initial_credentials(subject uuid, login_name text, digest text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = portal, pg_catalog, pg_temp AS $$
BEGIN
 IF NOT actor_admin() OR subject=actor_id() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE members SET username=login_name,password_hash=digest,password_temp_expires_at=now()+interval '7 days',auth_version=auth_version+1
 WHERE id=subject AND status='active' AND username IS NULL AND password_hash IS NULL AND NOT is_admin;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE sessions SET revoked_at=now() WHERE member_id=subject AND revoked_at IS NULL;
 UPDATE login_flows SET stage='locked' WHERE member_id=subject AND stage NOT IN ('complete','locked');
 RETURN true;
END $$;
-- Only the authenticated member (or an already proven password-change flow in auth.mjs) can rotate credentials.
CREATE FUNCTION rotate_login_credentials(subject uuid, login_name text, digest text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = portal, pg_catalog, pg_temp AS $$
DECLARE version integer;
BEGIN
 IF actor_id() IS DISTINCT FROM subject THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE members SET username=login_name,password_hash=digest,password_temp_expires_at=NULL,auth_version=auth_version+1
 WHERE id=subject AND status='active' AND password_hash IS NOT NULL RETURNING auth_version INTO version;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE sessions SET revoked_at=now() WHERE member_id=subject AND revoked_at IS NULL;
 UPDATE login_flows SET stage='locked' WHERE member_id=subject AND stage NOT IN ('complete','locked');
 RETURN version;
END $$;
REVOKE EXECUTE ON FUNCTION issue_initial_credentials(uuid,text,text),rotate_login_credentials(uuid,text,text) FROM PUBLIC;
