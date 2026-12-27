# Local operations and production gates
## Setup
1. Node 24, npm, fresh PostgreSQL 16+ (not an existing business database). Run npm ci. Copy .env.example to .env.local; secrets in local/private vault, not Git. Generate TOTP_ENCRYPTION_KEY with cryptographically secure 32 bytes.
2. Create dedicated database owner and login role named abyar_app through credential manager or DB admin. No password in SQL, no owner membership or BYPASSRLS. Owner connection only for migration/bootstrap, runtime connection only for web. Require verified TLS for remote data. Do not set PG SSL verification off.
3. npm run db:migrate with MIGRATION_DATABASE_URL. Then apply db/grants.sql as owner; e.g., use authorized psql connection without exposing connection strings on command line. Check role permissions. Migration script tracks checksum; forward-only migration, restore backup if failed. Only explicit authorized operator provisions initial director: set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_PHONE, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NUMBER in protected environment and run npm run db:bootstrap. Never use real contacts in dev or commit them. Bootstrap doesn't send OTP or create passwords. Subsequent members through planned admin workflow.
4. Configure Twilio Verify phone service and distinct Verify email service; configure supported email delivery integration/verified sender, 6-digit codes, permitted countries, credentials/scoped API keys, provider caps. Default PHONE_CHANNEL=sms. Optional whatsapp requires provider approval; change only after testing. Real billing may apply, do not send without user authorization. SMS+email mandatory, no mock runtime. Read official provider documentation in References.
5. npm run dev; app runs on localhost:3000, APP_ORIGIN exactly matches browser. For a protected build, npm run build can run without runtime secrets; npm start is blocked for auth unless PRODUCTION_APPROVED=true and HTTPS APP_ORIGIN. Use isolated staging and approved staging provider sandbox. Do not bypass gate for a public demo.
6. npm test and npm run build. No automatic remote Actions billing. Use disposable DB integration and browser acceptance before deployment.

## Recovery / operations (not implemented)
Verify identity out-of-band with authorized company representative, record ticket/approval with two-person review for director or lost factors, revoke existing sessions and flows, rotate verified contacts or reset TOTP only after approved procedure, alert previous channels, require fresh normal verification. Do not use email or phone as TOTP bypass. Build audited recovery tool and test before enrolling real members. Avoid ad hoc SQL resets.
Backups encrypted with tested restore and separately protected key material; audit exports protected; cleanup expired flows/sessions/limits according to approved retention, outbox retries, budget, monitoring and incident response. No external systems configured or paid for. Infrastructure and privacy signoff before deploying.

## References
- Twilio Verify start/check: https://www.twilio.com/docs/verify/api/verification ; https://www.twilio.com/docs/verify/api/verification-check
- Next auth: https://nextjs.org/docs/app/guides/authentication
- OTPAuth project: https://github.com/hectorm/otpauth
- RFC 6238: https://www.rfc-editor.org/rfc/rfc6238
Use current official source when implementing any provider changes. Verify config and real delivery separately; documentation is not proof of working production service.
