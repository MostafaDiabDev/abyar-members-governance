# Deployment preparation
Nothing here has been deployed or purchased. Production needs explicit authorization.

## Topology
TLS-terminating reverse proxy/WAF → web container (`--target web`, `abyar_app`) → PostgreSQL 16+. One worker container (`--target tools`, `abyar_worker`). ClamAV reachable only from the web container. A private persistent volume for `FILE_STORAGE_DIR`. Migrations are a one-off run of the tools image with the owner connection.

Starting size for 20–50 members: web 1 vCPU/1 GB, worker 0.25 vCPU/256 MB, ClamAV 1 vCPU/3 GB, PostgreSQL 1–2 vCPU/2–4 GB with point-in-time recovery. Files are on one volume, so run one web instance until an object-storage adapter exists.

## Configuration
`.env.example` documents every variable. Secrets belong in the host's secret manager. Database URLs must verify certificates (`sslmode=verify-full`). `TOTP_ENCRYPTION_KEY` and `FILE_ENCRYPTION_KEY` must be escrowed separately from backups: losing them makes enrolled factors and files unreadable. Neither supports rotation yet.

## Release
1. `npm ci && npm test && npm run test:pg && npm run build && npm run test:e2e && npm audit --omit=dev`
2. `scripts/backup.sh <dir>`
3. `npm run db:migrate` with the owner connection (checksums verified, grants re-applied)
4. Deploy web and worker, check `/api/health?ready=1`, sign in, check that a member cannot open `/admin`.

## Rollback
Redeploy the previous image. Migration 002 only adds to and tightens 001, but 0.1.0 has not been tested against it, so after a failed migration restore the backup into a **new** database and switch the connection. Migrations are forward-only.

## Staging checks that need real services
- [ ] SMS to each Saudi carrier, email delivery, code expiry; WhatsApp only after approval
- [ ] Enrolment scan with Google Authenticator, Microsoft Authenticator, Authy and 2FAS
- [ ] Real ClamAV with the EICAR file
- [ ] `TRUSTED_PROXY_HOPS` equals the actual proxy count; a forged `X-Forwarded-For` does not change the limit bucket
- [ ] Backup, off-host copy and timed restore
- [ ] Load test on the target size

## Go-live gate (all required before PRODUCTION_APPROVED=true)
- [ ] O01–O08 decided in writing; approved voting rule registered with its reference
- [ ] PDPL and bylaw questions in SECURITY.md answered by qualified advisers
- [ ] Independent security review, findings closed
- [ ] UAT signed by the client; design approved
- [ ] Monitoring, alert recipients, incident owner, backup schedule
- [ ] Written authorization from the product owner

## Recurring cost model
Prices change; confirm before budgeting.
- **Verification.** Twilio lists 0.05 USD per successful verification plus a channel fee by destination ([Verify pricing](https://www.twilio.com/en-us/user-authentication-identity/pricing/verify), read Dec 2026). A login uses two verifications: 0.10 USD plus one Saudi SMS and one email. 20 members × 8 logins a month ≈ 16 USD plus 160 SMS. The **Saudi SMS rate was not confirmed**; see the [Saudi price page](https://www.twilio.com/en-us/sms/pricing/sa). Step-up for members without an authenticator costs the same as a login, so enrolling the administrator saves money.
- **Hosting.** Depends on O05/O06. Google Cloud SQL lists Dammam (me-central2) as a region; its rates were not confirmed ([Cloud SQL pricing](https://cloud.google.com/sql/pricing)). Get quotes for the sizes above: web, worker, ClamAV, PostgreSQL, 20 GB private disk, off-host backup, WAF.
- **One-off.** Penetration test, legal/privacy review, WhatsApp sender approval if wanted.
