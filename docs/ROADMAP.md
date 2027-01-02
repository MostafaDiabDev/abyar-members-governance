# Roadmap and implementation status
Version 0.6.0. DONE = implemented and exercised by automated tests listed in TESTING.md. PARTIAL = usable with a stated gap. OPEN = not implemented. No production deployment, real records or real OTP delivery.

| Work item | Status | Remaining |
|---|---|---|
| F01 bootstrap, documentation | DONE | — |
| FR-A01–04 temporary username/password (D39), forced password rotation and member self-service | Implemented; see PASSWORD_AUTH.md and HANDOFF.md | Client acceptance/recovery/TOTP risk approval and real devices; no deployment |
| FR-A03–04 email-first login, member-selected approved mobile channel, sessions, step-up, device sessions | DONE (stubbed delivery and real PostgreSQL/HTTP; browser retest pending) | Live SMS/email/WhatsApp delivery test; independent review |
| TOTP enrolment, login, replay, two-person reset | DONE | Scan with each real authenticator app; O04, O09, O10 |
| FR-A01/02/05–08 members, import, contact change, suspension, board seat, administrator transfer | DONE | Notice to the *old phone* has no approved channel; old-email notice transport requires approval and live verification |
| FR-D dashboards | DONE | Client design approval |
| FR-V polls, rules, publish, close, cancel, certify, export | DONE | Real approved rule (O01); O03, O08 |
| FR-S ledger, corrections, member portfolio, import/export | DONE | Optional approved disclosures (valuation, nominal, distribution, ownership %) and own statement implemented, gated by O11; denominator disclosure and payment rules not implemented; certificates uploaded, not legal signing |
| FR-M meetings, calendar, RSVP, attendance, reschedule, reminders | DONE | Manual privacy-minimized ICS download implemented, requires approval in settings; external calendar accounts/invites/sync OPEN (only if approved) |
| FR-G minutes versions, approval by exact version, resolutions, follow-up | DONE | Legal effect (O02) |
| FR-C documents, versions, quarantine, encryption, news, support, notifications | DONE | Real ClamAV server test; local and S3-compatible adapters implemented (stub-tested); cloud credentials, retention, real storage verification OPEN |
| Email notifications | PARTIAL | TLS SMTP transport implemented with approval gate and stub tests; live delivery (O06) OPEN |
| Encryption rotation and storage migration | DONE (local/stub) | Offline rotation, migration and verification; actual cloud/KMS, key escrow and restore drill on target OPEN |
| Governance hardening | DONE | 003/004 RLS, contact delivery budget, exact-version minutes workflow; independent review pending |
| FR-OPS audit viewer, settings, exports, backup/restore scripts, worker | DONE | Health probe, optional controlled backup cycle and systemd examples implemented; target schedule, off-host copies, alert routing and approval still open |
| QA/NFR | PARTIAL | Manual assistive-technology pass, real devices, load on target hosting, penetration test, UAT |
| VPS source packaging and role/TLS preflight | DONE (code/config/local TLS test) | Real Docker/VPS, DNS and providers, live restore, monitoring and client approval |
| FR-I01 projects/investments, goals and committees | DONE (admin workspace; optional board scope) | Client-approved sources, committee authority and scope |
| FR-I02 tasks, milestones, contracts, risks and metrics | DONE | Sources, target monitoring/acceptance |
| FR-I03 scoped title search, private suggestions, printable personal statement, dark mode, install manifest | DONE | Real devices, brand and accessibility approval; no legal PDF/signing, no offline private data |
| Phase 3 AI / community, external workflow integrations | OPEN | Explicit scope, privacy and provider approvals; no external model or signing enabled |
| Production | OPEN | Every open decision and the DEPLOYMENT.md checklist |

## Next tasks, in order
- Temporary mode: review the new auth PR, prepare initial administrator credentials privately, test first login and own credential changes on staging; obtain O13 risk/recovery and release evidence. Resume approved external OTP only when client budget and providers are ready. No live provider is activated.
1. Client decisions O01–O12 (see DECISIONS.md). O01 blocks any real formal vote; O05 blocks any real personal data.
2. VPS hosting type selected. Approve provider/region, deploy the 0.6.0 staging stack using HOSTING.md and run live-provider checks (issue #1).
3. Approve notification provider and live TLS SMTP; verify generic content and old-address security notices.
4. Approve private storage residency/provider, perform migration/rotation/restore drill using STORAGE.md and validate IAM/versioning.
5. Independent security review and UAT, then the go-live checklist.
6. Record approved policies only after written decisions; O11 needs actual financial sources/values and authority, O06 calendar integration requires separate approval. Keep optional policies off otherwise. Use RELEASE.md to collect acceptance evidence.

For each change: identify requirement IDs, add negative tests, add a new migration (never edit an applied one), update this table.

| FR-A09 technical operator onboarding (D41–D42) | Implemented; migration 009, dedicated setup page, isolated account and initial director issuance | Real PostgreSQL/browser, independent security and UAT acceptance; no production gate change |
