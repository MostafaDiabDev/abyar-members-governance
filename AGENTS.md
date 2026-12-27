# Abyar implementation instructions (all agents)
Read README, docs/PRODUCT, docs/DECISIONS, docs/ROADMAP, docs/SECURITY and docs/TESTING before changes. Product owner Mostafa coordinates client decisions. Source hierarchy: explicit latest user decisions > client-scope document > Master PRD > proposals. Do not assert client sign-off without evidence.

## Invariants
- Invite-only; existing member identity. No public signup, social login, static code, dev bypass or shared credentials. Phone and distinct registered-email checks always required. Enrolled TOTP is required afterward; never replace mandatory factors without approval. No full session after partial verification.
- Administrator is also a board member, same account, exactly one vote if eligible. Board-only content is not exposed to regular members; administrative rights cannot alter votes or cast on behalf of others. Check current account state and session at the server on every operation, not just a layout or client control. Query scoped data inside auth.withMember. No browser access to DB or server-only modules.
- One vote per eligible person, snapshot electorate and approved policy at publication, exact option belongs to poll, authoritative server time, transactional closure, immutable records. Strict majority of valid affirmative/negative votes with approved quorum; never choose a real quorum, abstention policy, tie-breaker, publication policy or legal authority without client approval.
- Contribution ledger read-only to member, exact SAR numeric, admin changes append with audit, no trade/payment. Never generate financial balances or actual member records.
- Any new feature must include server authorization, RLS/grant review, negative tests, Arabic error/loading/empty states, accessibility and audit where necessary. Don't expose named ballots to peers or any external notification.
- No secrets, real PII, OTPs, QR seeds, session tokens, real client docs, production screenshots or logs in commits. Mock data only in tests; do not allow fake verification in runtime. Protect private repo; no deploy/purchase/credentials without explicit authorization.
- Preserve deployed migration checksums. Add new migrations; never rewrite applied schema. Run tests with low-privilege role and separate real PostgreSQL integration before claiming production readiness.
- Never enable PRODUCTION_APPROVED before documented business, privacy, infrastructure, live-provider, independent security and UAT review. No automatic paid CI. Use npm ci, npm test, npm run build locally.

## Delivery workflow
New feature branch + small commits; update requirement IDs in docs/ROADMAP and tests. Check existing status; don't repeat built work. Each handoff must list implemented/partial/not started, commands and exact results, migrations, decisions, risks, known defects, next task. Do not describe untested files as verified. Mark new assumptions explicitly in docs/DECISIONS. Keep README truthful.

## Working notes (0.2.0)
- Add a mutation only as an entry in `src/server/modules/*.mjs` (role, fresh, input, run). Load page data only through `load(role, fn)`. Update docs/AUTHORIZATION.md.
- New table: enable RLS, add policies, add the narrowest grant in `db/grants.sql`, pin `search_path = portal,pg_catalog,pg_temp` in every function, revoke EXECUTE from PUBLIC.
- Lock members with `FOR NO KEY UPDATE`, never `FOR UPDATE`: foreign keys from votes and notifications would deadlock.
- Before handing off: `npm test`, `npm run test:pg`, `npm run build`, `npm run test:e2e`, `npm run test:backup`.
- No inline `style` attributes (CSP). User-facing text is Arabic; error codes live in `src/domain/messages.mjs`.
