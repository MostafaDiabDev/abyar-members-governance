# QA & acceptance
Run npm ci; npm test; npm run build. Tests use fresh embedded PostgreSQL/PGlite schema and restricted runtime role, synthetic data, fake OTP delivery injected into service only. This tests SQL behavior but is not real distributed Postgres or provider E2E. No OTP sent to real recipients. Do not claim load, browser, production or penetration checks until executed.

| Case | Requirement | Expected |
|---|---|---|
| T01 | FR-A01 | Unregistered/inactive phone cannot enter, generic response; no delivery |
| T02 | FR-A03 | Correct phone code alone produces no session |
| T03 | FR-A03 | Registered email check on same flow; wrong/replayed code rejected |
| T04 | FR-A04 | Expired flow and 5 attempts lock; counter persists |
| T05 | FR-A05/07 | Disabled member / changed auth_version rejects existing session |
| T06 | FR-A06 | Contact change requests verified and revoked (pending) |
| T07 | FR-V scope | Member cannot read board poll via list/detail/direct API |
| T08 | FR-V | Board member and manager each one vote |
| T09 | FR-V | Option from different poll rejected; concurrent duplicate rejected |
| T10 | FR-V | Ineligible or closed/future poll rejected |
| T11 | FR-V | Published fields/options/snapshot and ballot immutable |
| T12 | FR-V | Correct strict majority and quorum with explicitly provided rule; no defaults |
| T13 | FR-V | Tie/not quorate cannot approve; abstention policy explicit |
| T14 | FR-V | Member reads own ballot only; manager named access |
| T15 | FR-S | Personal shares only, admin access; negative balance rejected on future admin write |
| T16 | FR-M | Meeting scoped invitation; RSVP independent of attendance (pending) |
| T17 | FR-G | Exact immutable minute version approval (pending) |
| T18 | FR-C | Private file access incl signed links & malicious file (pending) |
| T19 | FR-OPS | Audit, recovery and exports no secrets; notification failure no loss (pending) |
| T20 | TOTP | Fresh enrollment, code proof, session revocation, required on login, replay reject |
| T21 | SEC | CSRF, direct API, session expiry, idle, rate limit, provider failure, recovery: full browser/real provider pending |

Acceptance: complete all MVP criteria, independent auth/security review, approved governance rules, mobile/desktop accessibility, real PG and live-provider sandbox tests. PRD suggested performance goals not SLA: 50 simultaneous synthetic users, p95 reads ≤800 ms excluding provider, mobile LCP ≤2.5s, availability target 99.5%, RPO≤24h/RTO≤8h pending infrastructure and governance review. Measure rather than claim. Test time zone/RTL, keyboard focus, labels, errors and no clipping. Confirm backup restoration and no unauthorized data before launch.
