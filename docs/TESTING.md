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

**What is stubbed.** OTP delivery: unit tests inject a provider; browser tests preload `tests/e2e/network-stub.mjs`, which intercepts the Twilio host inside the test process. The application has no such switch. The virus scanner is a protocol-level stand-in for ClamAV.

## Coverage of required negative scenarios
| Scenario | Where |
|---|---|
| Member reads or votes in a board poll; attachment leak | governance, e2e |
| Member reads another member's ledger, documents, support thread | members, governance, e2e |
| Member or board member calls every administrator action | members (iterates the registry), e2e |
| Suspended member with a live session | members, e2e |
| Duplicate and 20 parallel votes; votes racing the close; parallel publication and withdrawals | governance (real PostgreSQL) |
| Vote after the deadline, before opening, after cancellation | integration, governance |
| Wrong, expired, exhausted OTP; reused TOTP; phone-only session; step-up with one channel | integration, members |
| MFA removal, role, contact and audit tampering with direct SQL as the web login | members |
| Download without permission, before publication, before scanning | governance, e2e |
| Changing certified results, ledger, minutes versions, resolutions | governance |

## Not tested
Real SMS, email or WhatsApp delivery; real authenticator apps; real ClamAV; Docker images (no daemon was available; the standalone server they contain was started directly); browsers other than Chromium; screen readers; target hosting under load; penetration test; UAT. Automated accessibility checks (axe, WCAG 2.2 A/AA rules) find only part of real barriers.
