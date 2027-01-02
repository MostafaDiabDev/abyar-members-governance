# Testing
| Command | What it runs | Needs |
|---|---|---|
| `npm test` | Unit and integration on embedded PGlite; 3 race tests skip | Node 24 |
| `npm run test:pg` | Same suite plus races on a throw-away real PostgreSQL cluster; migrations run through `scripts/migrate.mjs` as a non-superuser owner; web login is `abyar_app` | PostgreSQL server binaries (`PG_BIN` if not in `/usr/lib/postgresql`) |
| `npm run build && npm run test:e2e` | Chromium against the optimized build in staging mode. `test:e2e:flows` and `test:e2e:pages` run the halves separately | + Chromium (`npx playwright install chromium`, or `PW_CHROMIUM=/path`) |
| `npm run test:backup` | Encrypted backup, tamper refusal, restore, content comparison | PostgreSQL binaries, openssl |
| `npm run test:load` | 50 users for 20 s on the optimized build, then a burst of 50 votes | As e2e, without a browser |
| `npm run preview:synthetic` | Interactive preview with synthetic data on port 3100 | As e2e |

`E2E_SHOTS=dir` saves screenshots of every page at three widths.

**What is stubbed.** OTP delivery: unit tests inject a provider; browser tests preload `tests/e2e/network-stub.mjs`, which intercepts the Twilio host inside the test process. The application has no such switch. The virus scanner is a protocol-level stand-in for ClamAV. S3 tests use an in-memory command client, SMTP tests use an injected mailer; no live accounts or messages.

## Coverage of required negative scenarios
| Scenario | Where |
|---|---|
| Member reads or votes in a board poll; attachment leak | governance, e2e |
| Member reads another member's ledger, documents, support thread | members, governance, e2e |
| Member or board member calls every administrator action | members (iterates the registry), e2e |
| Suspended member with a live session | members, e2e |
| Duplicate and 20 parallel votes; votes racing the close; parallel publication and withdrawals | governance (real PostgreSQL) |
| Vote after the deadline, before opening, after cancellation | integration, governance |
| Wrong, expired, exhausted OTP; reused TOTP; email-only or phone-only session; step-up with one channel | integration, members |
| MFA removal, role, contact and audit tampering with direct SQL as the web login | members |
| Download without permission, before publication, before scanning | governance, e2e |
| Changing certified results, ledger, minutes versions, resolutions | governance |

## Not tested
Real SMS, email or WhatsApp delivery; real authenticator apps; real ClamAV; Docker images (no daemon was available; the standalone server they contain was started directly); browsers other than Chromium; screen readers; target hosting under load; penetration test; UAT. Automated accessibility checks (axe, WCAG 2.2 A/AA rules) find only part of real barriers.

## 0.3.0 regression additions
- hardening.test.mjs: forbidden board assignment via service/SQL, historical notice after demotion, unauthorized minutes direct publish and state access, provider reservation and quota, delivery failure; migration 003/004.
- storage.test.mjs: legacy decryption, wrong key/context/authentication, distinct keyrings, invalid/disabled configs, fake versioned S3, conditional operations, migration/rotation/hybrid failures, TOTP rotation and SMTP generic payload with TLS requirements.
- Backup drill: authenticated manifest, payload tampering, missing AUTH/destination/source, real PostgreSQL restore plus file decryption and RLS.
- Exact results and environment are maintained in HANDOFF.md. No claims of a live provider or independent penetration test.

## 0.4.0 deployment verification
- hosting.test.mjs validates no-overwrite config generation, distinct credentials, CA/hostname and restrictive stage/URL plus real role metadata and overgrant refusal. `npm run test:hosting:tls` needs real PostgreSQL, OpenSSL and psql, simulates fresh VPS role init, exact deployed pg_hba, TLS/SCRAM, migration and incorrect CA/password/plaintext rejection.
- Build standalone with `BUILD_STANDALONE=1 npm run build`, copy .next/static into .next/standalone/.next/static, then `E2E_STANDALONE=1 npm run test:e2e` / `test:load` to exercise the exact standalone server. See HANDOFF.md for measured results. Docker CLI configuration validation is not image building or running a Docker host.

## 0.5.0 regression additions
- `disclosures.test.mjs`: default closed policy, positive exact decimal record, negative validation, direct SQL RLS and no legacy grants, append-only correction/withdrawal, distinct subjects, own statement and calendar scope, cancellation, step-up and audit.
- `hosting.test.mjs`: actual PostgreSQL denies readiness for unsafe disclosure mutation grants/RLS disabled. `deploy.test.mjs` mocks Docker/curl commands to check health/approval/failure gating; not a real container run.
- `release.test.mjs` proves missing checks/invalid version/revision/mandatory N/A remain blocked. Complete check does not verify signatures.
- New browser workflow: enable synthetic approved policies in Arabic admin settings, enter own scoped disclosure, verify own CSV and minimal ICS, withdraw record, reject a forged owner ID; includes new admin page in the responsive/axe suite.
- See current HANDOFF.md for exact new totals. All test data are synthetic, no service activated.
- `upgrade.test.mjs` uses actual 001–004 migrations and recorded SHA-256, an existing synthetic ledger row and legacy placeholder row, then actual 005 migrate twice. Asserts unchanged old checksums, preserved records, closed policy, revoked legacy read, no fabricated disclosure. Real PostgreSQL concurrent revision test confirms only one successor commits.

## 0.6.0 additions
- institutional.test.mjs: default closed board policy and role denial, exact money, independent nested audience, stale writes, narrowly scoped assignee status, risk/KPI validation, legacy file guard, private suggestions, search, export and immutable history, committee scope and archive. Hosting metadata refuses institutional RLS disabled/history overgrant. Upgrade regression applies 006 and repeats migrations without loss of 004/005 evidence.
- Browser flow checks admin record and task creation, board assignee and search confidentiality, dark accessibility, print media, manifest/icons and private history exports; includes new routes in responsive/axe coverage. See HANDOFF.md for actual results.
- PostgreSQL-only simultaneous stale institutional revisions accept only one successful writer; actual 005→006 upgrade and repeat migration preserve prior disclosures and other records. Production-plan generator tests protected config, stage/host validation and permanently false initial flags; mock ops verify mismatched stage or approval/missing evidence prevents start. Actual Compose/Caddy config validates both stages; not a live host test.

## FR-A03–04 email-first regression
Integration/login-order tests cover email-first ordering, registered destination, approved WhatsApp/SMS, channel selection before email proof, unknown/disabled members, cross-stage replay, failed delivery, limits, expiry and invalidated identities. PostgreSQL-only race checks concurrent choice is reserved once; migration upgrade locks legacy partial flows. Chromium tests cover SMS selection and reload, partial-session denial and logout. No actual provider credentials or messages.

The optimized-server HTTP regression can also run without Chromium: `npm run build && npm run test:auth:http`; repeat with `E2E_WHATSAPP_APPROVED=true npm run test:auth:http` to exercise the approved-channel branch **only** in the network-stubbed test harness. This variable is not read by production runtime.

## D39 password mode
`tests/password-login.test.mjs` tests explicit mode and production gate, scrypt hashing, admin issuance, duplicate name, no session before forced rotation, TOTP/replay, suspension, credential-mode isolation, own edits/revocation, failed current password, no provider calls, denied direct SQL and role checks. Use `npm run test:password:http` and `npm run test:password:browser` after optimized build for actual HTTP and Chromium browser flows against disposable real PostgreSQL. Never use real user credentials. See HANDOFF for exact results.

D41: tests/technical-admin.test.mjs covers null membership identity, temporary password rotation, no OTP fallback, all forbidden corporate actions/exports/votes, TOTP requirement and proof, one-time director creation, client rotation, member list exclusion, RLS audience checks, non-conversion/ledger guard, own contact change and session invalidation. Test with real PostgreSQL before production.
