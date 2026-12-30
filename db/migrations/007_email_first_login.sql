SET LOCAL search_path = portal, pg_catalog;
-- Old partial challenges cannot be resumed under the reversed verification order.
UPDATE login_flows SET stage='locked' WHERE stage IN ('phone','email','totp');
ALTER TABLE login_flows ADD COLUMN phone_channel text CHECK (phone_channel IN ('sms','whatsapp'));
ALTER TABLE login_flows ADD CONSTRAINT login_flow_phone_proof_order CHECK (
 stage NOT IN ('phone','totp') OR (email_sid IS NOT NULL AND
 (stage <> 'totp' OR (phone_channel IS NOT NULL AND phone_sid IS NOT NULL)))
);
ALTER TABLE login_flows ADD CONSTRAINT login_flow_phone_sid_channel CHECK (
 stage NOT IN ('phone','totp') OR phone_sid IS NULL OR phone_channel IS NOT NULL
);
