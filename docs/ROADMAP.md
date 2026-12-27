# Handoff and implementation status
Version 0.1.0, foundation. Status labels: DONE = code exists and locally tested where specified; PARTIAL = schema/routes/service only; OPEN = no implementation. No production deployment, real records, external sends or service provisioning.

| Work item | Status | Next acceptance |
|---|---|---|
| F01 project bootstrap, Arabic layout, documentation | DONE | Review UI direction with client |
| FR-A03–04 login phases, provider adapter, passwordless session | DONE (fake provider tests) | Configure/test real services; trusted ingress limits & enumeration review |
| TOTP enrollment/login, replay check, revocation | DONE (integration tests) | Cross-app scan and recovery drill; review key management |
| FR-A01/02/05–08 member controls, imports, profile | PARTIAL | Admin create/disable, validate import, contact change and reset with fresh auth and audit; no real imports now |
| FR-D dashboard | PARTIAL | Connect upcoming tasks, meeting and document summaries; admin KPI reporting |
| FR-V vote list/detail/cast, snapshot/FK constraints, scoped RLS | DONE core slice | Real PG concurrency tests; UI end-to-end |
| FR-V publish/close/results/cancellation/export | PARTIAL | Transactional admin mutation and strict rule enforcement, immutable result, audit and approved policy. Do not add real defaults |
| FR-S personal totals and ledger schema | PARTIAL | Admin ledger writes transactional nonnegative validation, holdings statements/valuation/percentage, dividend/certificate |
| FR-M meetings | PARTIAL | Admin CRUD, invitation snapshot, RSVP, attendance, calendar, reminders |
| FR-G minutes/decisions | PARTIAL | File version hash, approval poll, archive/decision lifecycle |
| FR-C documents/news/notifications | PARTIAL | Private object storage, ACL, scanning, news publish, outbox worker |
| FR-OPS audit/settings/recovery | PARTIAL | Admin audit views, exports, emergency recovery, cleanup/monitoring |
| QA/NFR/security | PARTIAL | Browser, real PostgreSQL, concurrency, WCAG, load, restore, pentest/UAT |
| Production | OPEN | All open decisions, secure environment, provider smoke, no go-live without authorization |

## Next sprint — priority order
1. Provision a disposable PostgreSQL staging instance only after user chooses environment; test scripts and restricted grants. Keep all real personal data out.
2. Implement admin member management first, including one director constraint and recovery/contact change revocation. Add tests for direct unauthorized requests, last director, imports.
3. Implement admin poll creation and rule registry/review; publish transaction freezes electorate and approved rule, official options validated; close under same lock as cast_vote, persist result snapshot and decision, audit. Cover concurrency on real PostgreSQL. Add explicit status display and administrative named tally/export.
4. Implement meetings/minute approval and contribution ledger; remaining MVP supporting modules.
5. Review UI on desktop/tablet/mobile and all states; final client design approval. Delivery docs, UAT, production gates in SECURITY and OPERATIONS.

For each PR: identify requirement IDs, include negative tests and migration, update this table, record unresolved decisions. Do not mark placeholder routes complete. Use manual local CI commands by default, optionally workflow_dispatch once owner enables paid/free allowance.
