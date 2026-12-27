# Roadmap and implementation status
Version 0.2.0. DONE = implemented and exercised by automated tests listed in TESTING.md. PARTIAL = usable with a stated gap. OPEN = not implemented. No production deployment, real records or real OTP delivery.

| Work item | Status | Remaining |
|---|---|---|
| F01 bootstrap, documentation | DONE | — |
| FR-A03–04 login phases, sessions, step-up, device sessions | DONE (stubbed delivery) | Live SMS/email/WhatsApp delivery test; independent review |
| TOTP enrolment, login, replay, two-person reset | DONE | Scan with each real authenticator app; O04, O09, O10 |
| FR-A01/02/05–08 members, import, contact change, suspension, board seat, administrator transfer | DONE | Notice to the *old phone* has no approved channel; old-email notice is queued but not sent |
| FR-D dashboards | DONE | Client design approval |
| FR-V polls, rules, publish, close, cancel, certify, export | DONE | Real approved rule (O01); O03, O08 |
| FR-S ledger, corrections, member portfolio, import/export | DONE | Dividends, valuation, ownership % (O11) OPEN; certificates are uploaded private documents, not generated |
| FR-M meetings, calendar, RSVP, attendance, reschedule, reminders | DONE | External calendar invitations OPEN |
| FR-G minutes versions, approval by exact version, resolutions, follow-up | DONE | Legal effect (O02) |
| FR-C documents, versions, quarantine, encryption, news, support, notifications | DONE | Real ClamAV server test; storage is a single-host directory, object storage adapter OPEN |
| Email notifications | PARTIAL | Outbox, retry and preferences work; no transport shipped (O06) |
| FR-OPS audit viewer, settings, exports, backup/restore scripts, worker | DONE | Scheduled backups, monitoring and alert routing depend on hosting |
| QA/NFR | PARTIAL | Manual assistive-technology pass, real devices, load on target hosting, penetration test, UAT |
| Production | OPEN | Every open decision and the DEPLOYMENT.md checklist |

## Next tasks, in order
1. Client decisions O01–O12 (see DECISIONS.md). O01 blocks any real formal vote; O05 blocks any real personal data.
2. Choose hosting, create staging, run the live-provider checks in DEPLOYMENT.md (issue #1).
3. Choose an email transport and implement `transport.send()` for `src/server/worker.mjs`.
4. If hosting has no persistent private disk, add an object-storage adapter with the `put/get/remove` interface of `src/server/storage.mjs`.
5. Independent security review and UAT, then the go-live checklist.
6. After O11: dividends, valuations and statements.

For each change: identify requirement IDs, add negative tests, add a new migration (never edit an applied one), update this table.
