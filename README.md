# Abyar Members & Governance Portal | منصة أبيار للأعضاء والحوكمة

**Version 0.6.0 — temporary password-authentication update (D39), institutional release candidate for VPS staging: projects/investments, committees, goals, task/contract/risk/KPI tracking, scoped search, printable statements and install metadata; all previous functionality retained. Local/synthetic verification only. Not production-approved.** Private, Arabic-first, invite-only governance portal. No real members, votes, credentials or deployment are included, and no real OTP has ever been sent.

## Start here
1. [AGENTS.md](AGENTS.md) — non-negotiable rules, workflow and handoff protocol.
2. [Product baseline](docs/PRODUCT.md) — scope, requirements, rights, routes and workflows from Master PRD V1.0.
3. [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [API](docs/API.md).
4. [Decisions](docs/DECISIONS.md), [Roadmap/status](docs/ROADMAP.md), [Latest handoff](docs/HANDOFF.md), [Acceptance](docs/TESTING.md), [Operations](docs/OPERATIONS.md), [Deployment](docs/DEPLOYMENT.md), [Authorization matrix](docs/AUTHORIZATION.md), [Changelog](CHANGELOG.md), [Storage and key management](docs/STORAGE.md), [VPS onboarding / Arabic upload guide](docs/HOSTING.md), [release and acceptance checklist](docs/RELEASE.md), [institutional workspace user guide](docs/INSTITUTIONAL.md).

## Run
Use Node 24, npm, PostgreSQL 16+ (local disposable DB first). Install exact dependencies:
```sh
npm ci
npm test
npm run build
cp .env.example .env.local
# Configure a separate database owner connection, restricted runtime login and provider/test settings.
npm run db:migrate
# Applies migrations and grants. Create the abyar_app and abyar_worker logins first (docs/OPERATIONS.md).
npm run dev
```
To look around without credentials, with synthetic data in a disposable local PostgreSQL: `npm run build && npm run preview:synthetic`.

The client-requested temporary mode is `AUTH_MODE=password` (explicit in new env examples and generated web/owner configuration). It uses unique usernames, strong temporary passwords that must change before entry, optional enrolled TOTP, and no paid OTP provider. The existing `AUTH_MODE=otp` remains the legacy default when unset and refuses authentication without both configured verification services; it is not a runtime fallback. Development tests inject a fake provider **only in tests**, not in app routes. No default users or test OTPs in runtime. Creating the first administrator requires an explicit offline bootstrap; follow Operations. Never run a migration against an existing shared/prod database without a backup/review.

## VPS (Ubuntu + Docker)
For the approved hosting **type**, use `deploy/vps.sh init staging.example.com`, `prepare`, then configure approved provider credentials and use `bootstrap` and `start`. Read [HOSTING.md](docs/HOSTING.md) first. The stack has a private TLS PostgreSQL 16 database, standalone Next.js, dedicated worker, scanner, Caddy and offline owner tools. No live VPS, provider or production flag was activated. The root compose remains dev-only. Read RELEASE.md for the health probe, approved-window backup cycle and release checklist. Never confuse the checklist checker with actual release authority.

## Stack
Next.js App Router + React + Node.js, PostgreSQL private schema and SQL migrations, server-owned opaque sessions, Twilio Verify (registered email first, then member-selected SMS or explicitly approved WhatsApp; separate Verify services), OTPAuth TOTP with encrypted secret, QR pairing, Arabic RTL UI. Hosting is not chosen or purchased. PostgreSQL is portable; managed PostgreSQL including a reviewed Supabase deployment is possible (no browser Data API exposure).

## Status
Implemented: explicit temporary username/password mode and self-service username/password rotation; legacy login identified by registered phone, email OTP first, then explicit mobile channel and enrolled authenticator; member administration and imports; two-person identity changes; surveys, formal votes and minutes approval; meetings and attendance; decisions and follow-up; contribution ledger; private documents; news, support, notifications; audit, settings, exports; worker, backup and restore.

Added in 0.3.0: opt-in private S3-compatible storage, backward-compatible versioned keyrings and offline maintenance, optional TLS SMTP notifications, authenticated backups, stricter board notice access and minutes approval. All provider connections remain unapproved/unconfigured. Not implemented: dividends/valuation/ownership percentage, recovery codes, external calendar invitations, legal retention/purge automation. Not validated: real OTP delivery, actual S3/SMTP services, real authenticator apps and ClamAV, target hosting, independent security review, UAT. Details in [ROADMAP](docs/ROADMAP.md) and [TESTING](docs/TESTING.md).

Formal votes need a voting rule approved by the cooperative; the software ships none.

## Repository structure
```
app/              Next routes, Arabic workspace, API endpoints
src/domain/       Pure governance and permissions rules
src/server/       Server-only access, auth, voting, provider adapters
src/ui/           Client UI components; never trusted for authorization
db/migrations/    Versioned SQL schema; checksum tracked
db/grants.sql     Least-privileged runtime grants
scripts/          Migration/bootstrap/local checks
tests/            Node tests + embedded PostgreSQL integration tests
docs/             Product, security, API and handoff contracts
```

No automatic paid CI, hosting, SMS sends or public deployment are enabled.

Temporary authentication setup and migration: [PASSWORD_AUTH.md](docs/PASSWORD_AUTH.md). No provider keys, production deployment or approval are included.

**Technical onboarding (D41):** an optional owner-provisioned, non-member technical account can create the first corporate director after enrolling TOTP. It never votes or reads corporate records. See docs/PASSWORD_AUTH.md and docs/AUTHORIZATION.md; production remains separately gated.
