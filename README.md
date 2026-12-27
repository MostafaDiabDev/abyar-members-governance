# Abyar Members & Governance Portal | منصة أبيار للأعضاء والحوكمة

**Version 0.2.0 — MVP workflows implemented and locally tested. Not production-ready.** Private, Arabic-first, invite-only governance portal. No real members, votes, credentials or deployment are included, and no real OTP has ever been sent.

## Start here
1. [AGENTS.md](AGENTS.md) — non-negotiable rules, workflow and handoff protocol.
2. [Product baseline](docs/PRODUCT.md) — scope, requirements, rights, routes and workflows from Master PRD V1.0.
3. [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [API](docs/API.md).
4. [Decisions](docs/DECISIONS.md), [Roadmap/status](docs/ROADMAP.md), [Latest handoff](docs/HANDOFF.md), [Acceptance](docs/TESTING.md), [Operations](docs/OPERATIONS.md), [Deployment](docs/DEPLOYMENT.md), [Authorization matrix](docs/AUTHORIZATION.md), [Changelog](CHANGELOG.md).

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

The app refuses authentication without real, configured verification credentials. Development tests inject a fake provider **only in tests**, not in app routes. No default users or test OTPs in runtime. Creating the first administrator requires an explicit offline bootstrap; follow Operations. Never run a migration against an existing shared/prod database without a backup/review.

## Stack
Next.js App Router + React + Node.js, PostgreSQL private schema and SQL migrations, server-owned opaque sessions, Twilio Verify (SMS first; WhatsApp configurable; email separately configured), OTPAuth TOTP with encrypted secret, QR pairing, Arabic RTL UI. Hosting is not chosen or purchased. PostgreSQL is portable; managed PostgreSQL including a reviewed Supabase deployment is possible (no browser Data API exposure).

## Status
Implemented: login with phone, email and optional authenticator; member administration and imports; two-person identity changes; surveys, formal votes and minutes approval; meetings and attendance; decisions and follow-up; contribution ledger; private documents; news, support, notifications; audit, settings, exports; worker, backup and restore.

Not implemented: email transport, object storage, dividends/valuation/ownership percentage, recovery codes, external calendar invitations. Not validated: real OTP delivery, real authenticator apps and ClamAV, target hosting, independent security review, UAT. Details in [ROADMAP](docs/ROADMAP.md) and [TESTING](docs/TESTING.md).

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
