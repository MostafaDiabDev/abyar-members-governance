# Foundation handoff — 27 December 2026
## Verified locally
- npm install: success, lockfile committed with exact direct dependency versions.
- npm test: 19/19 passing (pure policy/provider tests and embedded PostgreSQL restricted-role integration), including invalid OTP attempt exhaustion, expiration, provider outage, dual verification, TOTP activation and replay protection, account disable, idle/auth-version invalidation, board isolation, single ballot, published immutability, future vote refusal and share isolation.
- npm run build: successful Next.js optimized build with member/admin, auth and vote routes.
- npm audit --omit=dev: 0 reported vulnerabilities at execution time; not an independent security audit.
- node scripts/check.mjs: required repository documents and schema exist.

Live provider, real PostgreSQL concurrency / deployment, browser interaction, actual data and production penetration tests have NOT been validated. No infrastructure provisioned. No secrets or real user records.

## First task for next developer
Read AGENTS, PRODUCT, SECURITY, DECISIONS and ROADMAP. Work on private branch: configure disposable staging PostgreSQL, test migration and grants under real role, then build members/admin operations with identity confirmation + revocation and audit. Do not enable real notification providers or formal official vote until approved. New migration for changes; no editing already-applied migration. Start on next feature branch from main, preserve all existing tests.

## Implementation choices made
Modular Next.js App Router, direct Postgres using pg, JS ES modules, no external API calls in tests. Runtime gate deliberately fails closed. SMS default; WhatsApp option only after provider configuration; email separate service; authenticator optional enrollment with required third step thereafter. Staging/production infrastructure, costs, formal quorum, recovery and organizational rules pending.
