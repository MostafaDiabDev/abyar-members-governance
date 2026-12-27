# Handoff — version 0.2.0, 27 December 2026
Branch `claude/youthful-feynman-yi6u7q`, based on `main` at de96a04. The commit is the branch tip (`git log -1`).
Stage: **MVP development complete for the workflows below; not staging-validated, not a release candidate, not production-approved, not deployed.**

## Implemented
Everything marked DONE in ROADMAP.md: login and step-up, member administration and imports, two-person identity requests, surveys/formal votes/minutes approval, meetings and attendance, resolutions and follow-up, ledger, documents, news, support, in-app notifications, audit, settings, exports, worker, backup/restore, Arabic RTL interface.

## Partial or missing
- Email notifications: queue and retry only, no transport (O06). Old-contact security notices therefore stay queued.
- Private files live on one host's disk; no object-storage adapter.
- Dividends, valuation, ownership percentage (O11); recovery codes (O10); external calendar invitations; encryption-key rotation.
- `PHONE_CHANNEL=whatsapp` is supported by the adapter and untested against Twilio.

## Verification run on this version (local container: Node 24.24, PostgreSQL 16, Chromium)
| Check | Result |
|---|---|
| `npm test` (PGlite) | 54 passed, 0 failed, 3 skipped (races need real PostgreSQL) |
| `npm run test:pg` | 57 passed, 0 failed, 0 skipped |
| `npm run build` | Succeeded |
| `npm run test:e2e:flows` + `:pages` | All 8 scenarios passed; 34 page addresses, no horizontal overflow at 1440/768/390 px, no axe WCAG A/AA violations at 1440 and 390 px |
| `npm run test:backup` | Passed: restore identical, tampering refused, RLS preserved |
| `npm run test:load` | 50 users, 986 requests, 0 errors, p95 38 ms; 50 simultaneous votes all stored. This machine, database on the same host |
| `npm audit` | 0 known vulnerabilities |
| Docker images | **Blocked**: no Docker daemon. The standalone server was started directly and answered |
| Real OTP, authenticator apps, ClamAV, penetration test, UAT | **Not run** |
| GitHub CI | **None**: no workflow exists, by project policy |

## Known defects and concerns
No open functional defect is known. Accepted limits are in SECURITY.md under "Known limits"; read them before staging.
Migration 001 is unchanged. Migration 002 is new and has only ever been applied to disposable databases.

## Decisions needed (DECISIONS.md)
O01 voting rule — blocks real formal votes. O02/O08 legal authority and certification. O03 result disclosure. O04 recovery and identity changes. O05 privacy, residency, retention — blocks real data. O06 hosting, SMS/email providers, budget. O07 brand and UI. O09 administrator MFA. O10–O12. Proposals D09–D20 should be confirmed or rejected by the owner.

## Next developer or agent
1. Read AGENTS.md (including "Working notes"), then DECISIONS.md and SECURITY.md.
2. Run the table above; `npm run preview:synthetic` shows the product with synthetic data.
3. Continue with "Next tasks" in ROADMAP.md. The first that needs no outside input is an object-storage adapter or key rotation; everything ahead of them needs a client decision or credentials.
