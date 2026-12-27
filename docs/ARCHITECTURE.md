# Architecture
## ADR overview
One modular Next.js application, no premature microservices. PostgreSQL is authoritative. Twilio Verify manages delivery/checks, OTPAuth manages app TOTP; no client-side DB or auth token. Hosting/vendor choices remain pending. This selects a portable direct Postgres interface rather than Supabase Auth so mandatory sequential phone+email is enforced using an opaque server session, even if deployed with Supabase Postgres.

Browser → same-origin Next.js server → transaction → private PostgreSQL schema. Server → Twilio Verify (only phone/email and code); approved TOTP seed encrypted at rest. Future worker → private storage/outbox. Browser is untrusted. Runtime DB login never owns schema or has BYPASSRLS. Keep owner credentials out of web service. Do not expose portal schema in any Data API.

## Model
- members: unique number/phone/email; all are members, is_board + is_admin cumulative flags, admin implies board, at most one admin. Protect last active admin through future admin workflow, no self-service role mutation.
- login_flows → member, auth_version, provider SIDs, phase, attempts, expiry; sessions → member/version, last_seen, absolute TTL and revocation, encrypted TOTP on member and enrollment bound to session. auth_limits persistent counters.
- polls → immutable voting_rules, optional minute_version; poll_options and eligible_voters composite PK; votes composite PK and FK to both; results snapshot; resolutions link result.
- meetings → agenda_items, meeting_invites, attendance; minutes → minute_versions → document_versions.
- share_entries append-only; dividends and valuations; documents → version hashes/private key; news, notifications, delivery_jobs; audit_events, imports, support_requests, settings.
- RLS reads scope, ownership and roles for sensitive domain tables; votes insert only for actor and eligible snapshot. The auth lookup tables are private server-only, not exposed. Actor is set transaction-locally after current session verification. App role has narrowly scoped privileges; db/grants.sql deliberately withholds all admin business mutation.
- vote guard checks active status, audience, current time and locks poll row; definer narrowly scoped to private trigger. Published poll/options/electorate immutable, votes/results/rules/share history/audit append-only. Owner/DBA can still alter schema, not tamper-proof. Add migration to audit/guard official publication/closure and formal options before enabling admin writes.
- API currently /api/auth/:action, /api/votes; all mutation requests same-origin JSON with Origin validation, HttpOnly cookies, no user-supplied member identity. Future modules follow auth.withMember transactional boundary.
- App Router dynamic protected layout plus server checks on child and API, no cache with personal data. Auth services use dependency injection. Test PGlite runs migrations and restricted role; real server concurrency still required.

## Module delivery order
Auth & DB foundation → member CRUD/import/recovery/roles → poll draft/publish/close/report → meetings/attendance/minute approval → portfolio management → library/news/notifications/outbox → UAT/security/production. UI and backend slice can proceed independently only when contracts remain aligned.
