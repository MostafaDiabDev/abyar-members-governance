# Abyar Members & Governance Portal | منصة أبيار للأعضاء والحوكمة

**Foundation 0.1.0 — not production-ready.** Private, Arabic-first, invite-only governance portal. This repository is the single handoff point for humans and coding agents. No real members, votes, provider credentials or deployment are included.

## Start here
1. [AGENTS.md](AGENTS.md) — non-negotiable rules, workflow and handoff protocol.
2. [Product baseline](docs/PRODUCT.md) — scope, requirements, rights, routes and workflows from Master PRD V1.0.
3. [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [API](docs/API.md).
4. [Decisions](docs/DECISIONS.md), [Roadmap/status](docs/ROADMAP.md), [Latest handoff](docs/HANDOFF.md), [Acceptance](docs/TESTING.md), [Operations](docs/OPERATIONS.md).

## Run
Use Node 24, npm, PostgreSQL 16+ (local disposable DB first). Install exact dependencies:
```sh
npm ci
npm test
npm run build
cp .env.example .env.local
# Configure a separate database owner connection, restricted runtime login and provider/test settings.
npm run db:migrate
# Apply db/grants.sql as migration owner after provisioning abyar_app.
npm run dev
```
The app refuses authentication without real, configured verification credentials. Development tests inject a fake provider **only in tests**, not in app routes. No default users or test OTPs in runtime. Creating the first administrator requires an explicit offline bootstrap; follow Operations. Never run a migration against an existing shared/prod database without a backup/review.

## Stack
Next.js App Router + React + Node.js, PostgreSQL private schema and SQL migrations, server-owned opaque sessions, Twilio Verify (SMS first; WhatsApp configurable; email separately configured), OTPAuth TOTP with encrypted secret, QR pairing, Arabic RTL UI. Hosting is not chosen or purchased. PostgreSQL is portable; managed PostgreSQL including a reviewed Supabase deployment is possible (no browser Data API exposure).

## Current functional slice
- Login phone → SMS or configured WhatsApp → email → optional enrolled authenticator → server session.
- Pair authenticator from a freshly verified session, prove code, revoke sessions, require it on subsequent logins.
- Protected member/administrator routes; personal contribution totals; scoped poll list/detail and one-vote submission; immutable vote + eligibility SQL constraints and RLS tests.
- Data model and navigation for all MVP modules. Admin CRUD, poll publication/closing, meetings/minutes, imports, notification worker, file storage, recovery and deployment are **not implemented**; routes intentionally display honest work-in-progress state.
- Automated local tests use embedded PostgreSQL/PGlite and fake verification; live SMS/email/WhatsApp not tested. Real Postgres concurrency, network, security and UAT pending.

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
