# Operations runbook
Production gates and costs are in DEPLOYMENT.md.

## Local setup
1. Node 24 and `npm ci`. Copy `.env.example` to `.env.local`.
2. Database: set `DEV_OWNER_PASSWORD`, `DEV_APP_PASSWORD`, `DEV_WORKER_PASSWORD` and run `docker compose up db clamav`, or use any empty PostgreSQL 16+ with an owner and the logins `abyar_app` and `abyar_worker` (no superuser, no BYPASSRLS, not members of the owner).
3. `npm run db:migrate` applies migrations and then `db/grants.sql`. If a role was created later, run it again.
4. First administrator: set `BOOTSTRAP_ADMIN_NAME/PHONE/EMAIL/NUMBER` in a protected environment and run `npm run db:bootstrap`. It refuses to run twice. Everyone else is added in the portal.
5. `npm run dev` for the site, `npm run worker` for the worker (`-- --once` for one cycle). Without Twilio credentials nobody can sign in, by design; to look around use `npm run build && npm run preview:synthetic`.

## Routine
| What | How |
|---|---|
| Worker | One instance. Closes polls, reminds 24 h before meetings, purges expired login data. Safe to restart. |
| Backup | `BACKUP_DATABASE_URL=… BACKUP_KEY_FILE=… FILE_STORAGE_DIR=… scripts/backup.sh <dir>` with keyring and MAINTENANCE_CONFIRMED=true after stopping web/worker; cloud export first (STORAGE.md). Copy off-host and escrow keys |
| Restore | `RESTORE_DATABASE_URL=… BACKUP_KEY_FILE=… RESTORE_FILES_DIR=… scripts/restore.sh <backup>` into an empty database, then `db:migrate`. Refuses a non-empty target. AUTH required, explicit exception for legacy restore; see STORAGE.md. Drill quarterly. |
| Logs | One JSON object per line on stdout. Alert on `error`, `worker.failed`, `db.pool_error`, `auth.sms_budget_exhausted`, repeated `auth.flow_locked`, `access.denied`, `file.infected`, `file.cleanup_deferred` and storage/backup verification failures |

## Account recovery
Lost phone, email or authenticator: a board member verifies the person outside the portal, submits a request under «طلبات الهوية» with an evidence reference, and a **different** board member approves. Requires the recovery policy to be recorded in Settings. If the administrator is unavailable, two other board members can do it. There is no other path; never edit members with ad hoc SQL.

## Incidents
1. Contain: suspend the account (ends its sessions immediately) or stop the web container. Revoke the affected credential at its provider.
2. Preserve: take a backup and copy the logs before changing anything.
3. Assess with the audit export: `login.*`, `identity.*`, `member.*`, `setting.*`, `document.downloaded`, `export.created`.
4. Rotate: database passwords, Twilio key. Ending every session needs an owner-approved statement incrementing `auth_version`.
5. Notify the owner; legal decides on regulator and member notification (O05). Record cause and follow-up.

## Troubleshooting
| Symptom | Cause |
|---|---|
| Login says service unavailable | Configuration incomplete, or production build without staging/approval gate. See the `error` log line, then `src/server/config.mjs` |
| Code never arrives, no error shown | Same answer is shown on purpose. Check `auth.delivery_failed`, `auth.start_limited`, `auth.sms_budget_exhausted` |
| `permission denied` after a migration | Grants missing: run `npm run db:migrate` |
| Upload stays «بانتظار الفحص» | Scanner unreachable; fix it and press «إعادة الفحص» |
| Every POST returns 403 | `APP_ORIGIN` differs from the browser address |
| Formal vote cannot be created | No approved rule registered (O01) |
| Migration checksum changed | An applied file was edited. Restore it; add a new migration |

## References
- Twilio Verify start/check: https://www.twilio.com/docs/verify/api/verification ; https://www.twilio.com/docs/verify/api/verification-check
- Next auth: https://nextjs.org/docs/app/guides/authentication
- OTPAuth project: https://github.com/hectorm/otpauth
- RFC 6238: https://www.rfc-editor.org/rfc/rfc6238
Use current official source when implementing any provider changes. Verify config and real delivery separately; documentation is not proof of working production service.

## Monitoring and provider readiness
Probe `/api/health` for liveness and `/api/health?ready=1` for application configuration and DB schema readiness; this does not prove external provider health. Route redacted alerts to a client-approved recipient, test failure and recovery in staging. Configure TLS SMTP only after O06, with `SMTP_APPROVED=true`, a matching HTTPS origin and approved sender, and enable email policy in Settings with reference; members opt in. Keep worker-only credentials out of web service.

## VPS operations (0.4.0)
Use deploy/vps.sh and HOSTING.md. Worker heartbeat is local and non-sensitive; monitor Docker health and redacted errors, configure alert routing only with client permission. Owner backup/upgrade stops public edge, web and worker; restart only after verification. Owner credentials never enter web/worker. Backups volume is not an off-host backup until export/copy and verification.

## 0.5.0 staging operations
Use HOSTING.md plus RELEASE.md. `./deploy/vps.sh health` returns nonzero for unhealthy/absent service, stale worker (Docker health), HTTPS or readiness failure. It does not send alerts or perform live OTP. `backup-cycle --approved-window` requires preexisting healthy stack, stops public services, creates authenticated backup, then runs full preflight/start on success only. A host-local flock prevents simultaneous scripted mutating operations. It is not a live/continuous backup or retention manager. Set a reviewed downtime window, alarm policy, off-host destination and restore owner first. Keep credentials and evidence files in ignored deploy/config or a protected vault.

## Institutional records
Administrative records have append-only before/after revision history, included in normal PostgreSQL backup/restore. For archived spaces the operator must explicitly change status before changing child records. Export the history via administrator-only fresh proof; never share it with ordinary members. No automatic retention or legal approval. See INSTITUTIONAL.md.
