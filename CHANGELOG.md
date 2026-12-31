# Changelog

## Unreleased — D39 temporary password mode
- Invite-only username/password with forced first-login rotation, seven-day temporary expiry, optional enrolled TOTP and password-based step-up; preserve legacy OTP mode without fallback.
- Administrator create/provision initial access; member-only change of username/password, revocation, scoped recovery, salted scrypt, migration 008 and mode-specific production evidence; no deployment or approvals changed.

## 0.6.0 — 28 December 2026 (institutional release candidate)
- Added projects/investments, committees, strategic goals, tasks, milestones, contracts, risks and metrics; independent board scope and immutable revision history.
- Added executive indicators, title-only scoped search, private ideas, print-to-PDF via browser, theme preference and install metadata/icon assets (no private-data cache).
- New migration 006 and readiness checks; no new dependencies, providers, legal approvals or real records. Existing architecture and auth preserved.

## 0.5.0 — 27 December 2026 (release candidate)
- Optional policy-gated, member-specific financial disclosures, date/period reporting, immutable corrections and withdrawal, own CSV statements and administrative disclosure export. No derived financial rules or data.
- Minimal private manual ICS meeting download; no connected provider or invitations.
- Migration 005; exact numeric/RLS and additional permission preflight, local health probe, approved-window backup cycle, operator lock, systemd examples and release evidence checker.
- Revalidated real PostgreSQL, optimized standalone, browser flows, backup/restore, TLS role separation and load; see HANDOFF.md. No production authorization.

## 0.4.0 — 27 December 2026 (hosting readiness)
- Added isolated VPS Docker Compose stack with private TLS PostgreSQL, Caddy HTTPS, web + worker + scanner, owner-only tools. Host-only secret and CA generation; prepare/bootstrap/start/backup/export/upgrade scripts.
- Database role and grant verification, strict hosting connection checks, worker heartbeat, actual PostgreSQL TLS/SCRAM regression and standalone browser/load test support.
- Arabic upload and operations runbook. No production activation or provider purchase.

## 0.3.0 — 27 December 2026 (development branch)
- Migrations 003/004: board confidentiality for tasks and notifications, minutes publication/evidence guards, contact delivery reservation.
- Private S3-compatible object storage, legacy-compatible versioned encryption, offline verification/migration/rotation, generic opt-in TLS SMTP adapter.
- Authenticated and verified backup/restore, readiness probe, Arabic audience-aware assignment/verification status UI.
- Deployment, recovery and handoff documentation updated; no production approval, vendor activation or live data.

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

### Technical onboarding (D41, pending release)
- Separate non-member technical operator, initial director setup with TOTP, personal credential/contact editing, excluded from member exports and governance. Migration 009; previous migrations unchanged. No production authorization implied.
