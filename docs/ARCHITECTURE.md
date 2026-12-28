# Architecture
## ADR overview
One modular Next.js application, no premature microservices. PostgreSQL is authoritative. Twilio Verify manages delivery/checks, OTPAuth manages app TOTP; no client-side DB or auth token. Hosting/vendor choices remain pending. This selects a portable direct Postgres interface rather than Supabase Auth so mandatory sequential phone+email is enforced using an opaque server session, even if deployed with Supabase Postgres.

Browser → same-origin Next.js server → transaction → private PostgreSQL schema. Server → Twilio Verify (only phone/email and code); approved TOTP seed encrypted at rest. Web → encrypted storage adapter (local/S3/hybrid); restricted worker → maintenance/outbox functions → optional TLS SMTP. Browser is untrusted. Runtime DB login never owns schema or has BYPASSRLS. Keep owner credentials out of web service. Do not expose portal schema in any Data API.

## Model
- members: unique number/phone/email; all are members, is_board + is_admin cumulative flags, admin implies board, at most one admin. Protect last active admin through future admin workflow, no self-service role mutation.
- login_flows → member, auth_version, provider SIDs, phase, attempts, expiry; sessions → member/version, last_seen, absolute TTL and revocation, encrypted TOTP on member and enrollment bound to session. auth_limits persistent counters.
- polls → immutable voting_rules, optional minute_version; poll_options and eligible_voters composite PK; votes composite PK and FK to both; results snapshot; resolutions link result.
- meetings → agenda_items, meeting_invites, attendance; minutes → minute_versions → document_versions.
- institutional_spaces → institutional_items and institutional_seats, immutable institutional_history with before/after revisions; source references and independent parent/child audience gates.
- share_entries append-only; portfolio_disclosures approved member-specific immutable snapshots with linked revisions; legacy dividends and valuations tables are retained but not accessible by the runtime; documents → version hashes/private key; news, notifications, delivery_jobs; audit_events, imports, support_requests, settings.
- RLS reads scope, ownership and roles for sensitive domain tables; votes insert only for actor and eligible snapshot. The auth lookup tables are private server-only, not exposed. Actor is set transaction-locally after current session verification. App role has narrowly scoped privileges; since 0.2.0 db/grants.sql grants drafts and append-only writes, official transitions only through functions.
- vote guard checks active status, audience, current time and locks poll row; definer narrowly scoped to private trigger. Published poll/options/electorate immutable, votes/results/rules/share history/audit append-only. Owner/DBA can still alter schema, not tamper-proof. 
- All mutation requests same-origin JSON with Origin validation, HttpOnly cookies, no user-supplied member identity.
- App Router dynamic protected layout plus server checks on child and API, no cache with personal data. Auth services use dependency injection. Test PGlite runs migrations and restricted role; real server concurrency still required.

## Request path (0.3.0)
```mermaid
flowchart LR
 B[Browser] -->|page| P[proxy.js: CSP nonce] --> L["portal.mjs load(role)"]
 B -->|"POST /api/actions/:name"| H[http.mjs: origin, size, errors] --> R[actions.mjs registry: role + step-up] --> V[validate.mjs]
 L --> T[auth.withMember transaction]
 V --> T
 T --> D[(portal schema: RLS + guards)]
 T -->|official transitions| F[SECURITY DEFINER functions]
 F --> D
 W[worker: abyar_worker] -->|EXECUTE only| F
```
- Every mutation is one entry in `src/server/modules/*.mjs` with `role`, `fresh`, `input`, `run`. There is no other place to authorize. Adding an action automatically subjects it to the "every action denies members" test.
- Three layers must agree for an official act: registry (role, step-up), RLS/column grants (what the login may write), database functions (state machine, actor re-check). The web login has **no** grant for poll status, electorate, results, phone, email or the administrator flag.
- `src/domain/messages.mjs` maps stable error codes to Arabic; database rules raise the same codes.
- Time-based closing needs no worker: pages call `close_due_polls()`; the worker covers idle periods.
- Files: sniff → scan → AES-256-GCM encrypt → store → database row. Download: RLS → audit → decrypt → SHA-256 check.
- Ledger money is `numeric(18,2)` in SQL and a string in JavaScript; disclosure values use exact numeric with explicit range/scale checks (2 decimals for dividends, up to 4 for per-share figures and percentages).
- UI: tokens in `app/globals.css`, server components in `src/ui/kit.jsx`, interactive ones in `src/ui/forms.jsx`. Style attributes are avoided because the CSP forbids inline styles.

## Core relations
```mermaid
erDiagram
 members ||--o{ sessions : has
 members ||--o{ identity_requests : subject
 members ||--o{ share_entries : owns
 members ||--o{ portfolio_disclosures : owns
 portfolio_disclosures |o--o| portfolio_disclosures : supersedes
 share_entries |o--o| share_entries : corrects
 voting_rules |o--o{ polls : governs
 polls ||--o{ poll_options : offers
 polls ||--o{ eligible_voters : freezes
 members ||--o{ eligible_voters : listed
 eligible_voters ||--o| votes : casts
 poll_options ||--o{ votes : chosen
 polls ||--o| results : closes
 results ||--o| result_certifications : certified
 results ||--o| resolutions : supports
 resolutions ||--o{ action_items : follow_up
 meetings ||--o{ action_items : follow_up
 meetings ||--o{ agenda_items : has
 meetings ||--o{ meeting_invites : invites
 meeting_invites ||--o| attendance : recorded
 meetings ||--o{ meeting_changes : history
 meetings ||--o| minutes : has
 minutes ||--o{ minute_versions : versions
 minute_versions ||--|| document_versions : exact_file
 minute_versions |o--o{ polls : approval
 documents ||--o{ document_versions : versions
 polls ||--o{ poll_documents : attaches
 document_versions ||--o{ poll_documents : attached
 notifications ||--o{ delivery_jobs : outbox
 support_requests ||--o{ support_messages : thread
```

## Storage and operational boundaries (0.3.0)
- The server owns encryption/decryption and authorization; S3 receives ciphertext only. Version IDs, conditional operations and DB SHA-256 protect immutable document payloads. See STORAGE.md.
- The offline owner maintenance tool rotates member/enrolment TOTP ciphertext transactionally and verifies/copies/rotates files. It is not exposed to any web or worker role. Backups authenticate the encrypted manifest and verify referenced files.
- Notification visibility and outbox selection use the live recipient role and source scope. Contact change reserves a request/quota before external delivery. SMTP is a separately approved generic-notice transport, not login OTP.

## VPS deployment package (0.4.0)
Owner selected the VPS/Ubuntu/Docker hosting type, not vendor/region. deploy/compose.yaml isolates edge HTTPS, Next standalone web, PostgreSQL TLS/SCRAM, scanner and worker on private networks. Separate generated per-service configuration; owner operations are an on-demand profile, not a permanent application service. Role preflight validates actual database connection and grants, not just URL. See HOSTING.md.
