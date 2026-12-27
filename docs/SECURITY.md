# Security baseline and unresolved gates
This is engineering scaffolding; no independent audit or production assurance. Threats: OTP pumping, enumeration, SIM swap, mailbox compromise, phishing, credential theft, insider access, direct API/IDOR, stale sessions, race with poll close, replay, CSRF, leaked PII, backup loss.

## Implemented controls
- Invite-only lookup of canonical phone; email fetched solely from member record. Provider returns verification SID; verify checks exact SID and approved status, separate service for phone/email. Unknown/disabled contacts receive generic start response with decoy flow, no send. Timing differences remain a risk; validate at ingress. No plaintext OTP persistence.
- Flow random 256-bit token hashed in DB, 10-minute absolute timeout, up to 5 attempts per stage, one active flow per member; start limit 3/10 minutes per phone, 30/min global; check limit 150/min global. Persistent counters; cap and cleanup jobs needed. Provider resend may reuse code within its own TTL; no promise that a new code is issued when restarting. Provider failure fails closed; no automatic fallback or skip. Separate Verify services, configure 6-digit code and match provider TTL; app TTL may be shorter.
- Session random token hashed; only issued after phone+email (+ enrolled TOTP). HttpOnly, Secure for HTTPS, SameSite Strict, Path=/, __Host- prefix on HTTPS; 8h absolute, 20m idle; validated against live role/status/auth_version. Logout revokes. Origin exact match for writes. App runtime is blocked in production without explicit approval flag + HTTPS; no development login bypass.
- TOTP standard RFC 6238 using OTPAuth, 6 digits/30s ±1 window, reject reuse via last accepted time step within transaction. Seed AES-256-GCM with random IV and member ID associated data, server-only external encryption key. Enrollment requires fresh session ≤5min, pending secret bound to session for 5min, bounded attempts, QR/manual key no-store; confirm then auth_version++ and revoke all sessions. TOTP optional to enroll, mandatory once enabled. No self-service disable or fallback implemented. Administrator TOTP mandate and passkeys are suggested later, not client decisions.
- No secrets in error logs. Domain SQL scope rules, RLS on contacts' related domain data, no public grants, app role scoped to read domain/insert ballots/auth only. Server checks both layouts and every sensitive API. Browser never gets database credentials or session token JSON. Audit essential auth and successful vote actions, not all failures yet.

## Added in 0.2.0
| Threat | Control |
|---|---|
| Administrator impersonates a member by changing their contacts or factor | No column grant on phone/email/is_admin; enrolled TOTP cannot be cleared by the web login; two-person identity requests; the affected member and previous email are notified |
| Administrator manipulates a vote | No grant on status, electorate, results; ballots insert-only for the actor; choices hidden while open; result snapshot hashed at certification |
| Temp-table shadowing of definer functions (found in 001: `pg_temp` was searched first) | Every function pins `search_path = portal, pg_catalog, pg_temp`; TEMP revoked from PUBLIC |
| Stolen idle session | Step-up within 10 minutes for sensitive actions; members see and end their sessions; suspension or role change ends sessions at once |
| Enumeration by response time | SMS is sent after the response (`after()`); same body for unknown numbers |
| SMS pumping, brute force | Per phone, per IP (trusted proxies only), global per minute, per day; five attempts per stage; lockouts raise a security alert |
| XSS, clickjacking | Nonce CSP without `unsafe-inline`, `frame-ancestors 'none'`, React escaping, bidi control characters stripped from input |
| CSRF | SameSite=Strict, exact Origin match and JSON content type on every mutation |
| Malicious upload | Content sniffing, macro-enabled Office refused, ClamAV, quarantine when scanning fails, attachment + sandbox CSP |
| Spreadsheet formula injection / zip bomb | Exports neutralized; 20 MB decompressed cap; no formula evaluation |
| Audit forgery | Insert-only, only in the actor's own name; before login only `auth` events |
| Leak through attachments | Publishing refuses a board or private document on an all-member poll or meeting |

## Known limits
- The database owner or host administrator can alter anything. Tamper evidence against them needs off-host log/backup copies.
- `members`, `sessions` and login tables have no RLS: the web login must look people up before anyone is authenticated. A code-execution compromise of the web service exposes contacts. Keep the service private and patched.
- An administrator can create a new member and give them a board seat, which could supply a colluding approver. Mitigation: creation and seat changes are audited and every board member is notified.
- Someone who knows a member's number can use up that number's three codes per ten minutes. Needs ingress bot control.
- A signed-in member learns whether a phone or email is already registered when requesting a contact change.
- SMS and email codes are not phishing-resistant (O09).
- Reviewed here by the implementing agent and automated tests only. This is not an independent audit.

## Compliance questions for qualified advice (O05)
Lawful basis and privacy notice; data residency and cross-border transfer to the SMS provider under PDPL; retention and erasure against append-only governance records; breach notification; processor agreements; validity of electronic votes and minutes under the cooperative's bylaws. No compliance claim is made.

## Before any production approval
- Registered live SMS/email provider accounts, sender approval, distinct services with 6-digit codes, email integration, carrier delivery Saudi Arabia test, test failure/replay/limits. WhatsApp optional only after business/template approval. Confirm privacy/data location and provider terms with authorized client; do not make legal claims.
- Distributed ingress/WAF IP/device rate limiting and bot controls (trust forwarding chain only after deployment architecture confirmed), enumeration timing review, global quota budget/alerts, rate counter expiration and flow/session cleanup; prevent large body at ingress. Provider availability/runbook.
- Real PostgreSQL deployment with TLS verified certificate, least privilege, RLS tests under actual runtime login and adversarial direct API tests; no public DB schema/bucket, encryption at rest, backup/restore drill. Rotate and recover encryption key by planned versioned keyring; do not rotate uncoordinated. Secrets stored in approved secret manager.
- Independently review auth custom orchestration, recovery, session/timing/race, CSP with Next nonce, headers/HSTS, dependencies/lockfile, CSRF, XSS, abuse, data exports/imports and storage. Test real concurrent votes and closure; allow admin TOTP recovery only through multi-person identity confirmation and documented audit. No SMS/email-only bypass after enrollment.
- Step-up reauthentication before sensitive admin operations, session revocation and old-channel notification on contact/role changes; no last active admin removal. Security reviews and monitoring alerts/redaction. Data retention and jurisdiction policy, incident and disaster plan.
- Production approval includes written client confirmation of rules/quorum, result disclosure and authority; actual acceptance and penetration testing. No production data at present.
