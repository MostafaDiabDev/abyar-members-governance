# Deployment preparation
Nothing here has been deployed or purchased. Production needs explicit authorization. The owner chose VPS + Ubuntu + Docker as hosting type; see [HOSTING.md](HOSTING.md) for the separate VPS compose, staging setup, unapproved production-plan mode and Arabic runbook. No vendor/region approval implied.

## Topology
TLS-terminating reverse proxy/WAF → web container (`--target web`, `abyar_app`) → PostgreSQL 16+. One worker container (`--target tools`, `abyar_worker`). ClamAV reachable only from the web container. A private persistent volume for local storage or a reviewed private versioned S3-compatible bucket. Migrations are a one-off run of the tools image with the owner connection.

Starting size for 20–50 members: web 1 vCPU/1 GB, worker 0.25 vCPU/256 MB, ClamAV 1 vCPU/3 GB, PostgreSQL 1–2 vCPU/2–4 GB with point-in-time recovery. Use a single web instance with local disk. Cloud deployment requires live IAM, adapter and recovery checks before scaling.

## Configuration
`.env.example` documents every variable. Secrets belong in the host's secret manager. Database URLs must verify certificates (`sslmode=verify-full`). `TOTP_ENCRYPTION_KEY` and `FILE_ENCRYPTION_KEY` must be escrowed separately from backups: losing them makes enrolled factors and files unreadable. Versioned keyrings preserve backward decryption; see STORAGE.md for offline rotation, storage migration and backup escrow. SMTP notification and WhatsApp approval gates default false.

## Release
1. `npm ci && npm test && npm run test:pg && npm run build && npm run test:e2e && npm audit --omit=dev`
2. Stop web/worker; verify and back up DB plus files with the keys and approval controls in STORAGE.md.
3. `npm run db:migrate` with the owner connection (checksums verified, grants re-applied)
4. Deploy web and worker, check `/api/health?ready=1`, sign in, check that a member cannot open `/admin`.

## Rollback
Migrations are forward-only. Before rollback, note that 0.2.0 cannot read new key-envelope ciphertext. Do not blindly deploy an older image. Restore a pre-change backup and matching files/keys into an isolated **new** database, verify, then switch the connection with owner approval and reconcile any intervening business records.

## Staging checks that need real services
- [ ] SMS to each Saudi carrier, email delivery, code expiry; WhatsApp only after approval
- [ ] Private bucket versioning, conditional writes, least-privileged IAM, migration/rotation, verified export and restore; owner-approved SMTP TLS and deliverability
- [ ] Enrolment scan with Google Authenticator, Microsoft Authenticator, Authy and 2FAS
- [ ] Real ClamAV with the EICAR file
- [ ] `TRUSTED_PROXY_HOPS` equals the actual proxy count; a forged `X-Forwarded-For` does not change the limit bucket
- [ ] Backup, off-host copy and timed restore
- [ ] Load test on the target size

## Go-live gate (all required before PRODUCTION_APPROVED=true)
- [ ] O01–O12 decided in writing or explicitly marked not applicable for optional features; approved voting rule registered with its reference
- [ ] PDPL and bylaw questions in SECURITY.md answered by qualified advisers
- [ ] Independent security review, findings closed
- [ ] UAT signed by the client; design approved
- [ ] Monitoring, alert recipients, incident owner, backup schedule
- [ ] Written authorization from the product owner
- [ ] Complete and independently verify the evidence register in [RELEASE.md](RELEASE.md); a structural check does not authorize go-live.

## Recurring cost model
Prices change; confirm before budgeting.
- **Verification.** Twilio lists 0.05 USD per successful verification plus a channel fee by destination ([Verify pricing](https://www.twilio.com/en-us/user-authentication-identity/pricing/verify), read Dec 2026). A login uses two verifications: 0.10 USD plus one Saudi SMS and one email. 20 members × 8 logins a month ≈ 16 USD plus 160 SMS. The **Saudi SMS rate was not confirmed**; see the [Saudi price page](https://www.twilio.com/en-us/sms/pricing/sa). Step-up for members without an authenticator costs the same as a login, so enrolling the administrator saves money.
- **Hosting.** Depends on O05/O06. Google Cloud SQL lists Dammam (me-central2) as a region; its rates were not confirmed ([Cloud SQL pricing](https://cloud.google.com/sql/pricing)). Get quotes for the sizes above: web, worker, ClamAV, PostgreSQL, 20 GB private disk, off-host backup, WAF.
- **One-off.** Penetration test, legal/privacy review, WhatsApp sender approval if wanted.

## 0.6.0
Migration 006 and grants are required. The standalone Docker image must copy public/ in addition to .next/static for installation icons. Run full regressions, institutional RLS and role preflight, target browser tests, and institutional acceptance in INSTITUTIONAL.md. Keep the board workspace policy off until approved. No automatic service worker or new external provider.
