# Changelog
## 0.2.0 — 27 December 2026
- Member administration: create, edit, suspend, board seats, CSV/XLSX import with preview, exports, session control.
- Two-person identity requests: contact change, authenticator reset, administrator transfer. Step-up verification.
- Polls: rules registry, drafts, publication, timed closing, SQL tally, certification, cancellation, named export.
- Meetings, calendar, RSVP, attendance, rescheduling, minutes versions, resolutions, follow-up tasks.
- Ledger with exact SAR, reversing corrections and import; member portfolio.
- Encrypted private documents with malware quarantine; news, support, notifications, email outbox (no transport).
- Dashboards, audit viewer, policy settings; Arabic RTL design system.
- Worker with its own restricted login, encrypted backup/restore, container files, staging mode, health checks.
- Security: `pg_temp` shadowing fixed in 001 functions, nonce CSP, delivery after response, IP and daily OTP budgets.
- Tests: real PostgreSQL, races, browser, accessibility, backup drill, load.
- Migration `002_governance_operations.sql`. `db:migrate` now also applies grants.

## 0.1.0 — 27 December 2026
Foundation: login phases, TOTP, schema, one-vote slice.
