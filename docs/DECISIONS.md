# Decision registry
| ID | Status | Decision/context |
|---|---|---|
| D01 | User-confirmed | Invite-only; phone + separate email OTP required; SMS default chosen 27 Dec; login ordering superseded by D37. |
| D02 | User-confirmed | Allow optional authenticator application. Engineering interpretation: once enabled, mandatory in addition to both channels. |
| D03 | User-confirmed | 17 initial; 5 board incl. general manager; admin has cumulative member+board rights with one vote. |
| D04 | User-confirmed | ALL or BOARD polls, one vote per eligible member; named votes available to administration. |
| D05 | User-confirmed | Majority of valid votes with approved quorum; no real threshold decided. |
| D06 | User-confirmed | Admin manages shares; members read their own only. MVP first. |
| D07 | Engineering proposal | Next.js/React + direct PostgreSQL + private schema/RLS. Hosted vendor pending; Twilio Verify SMS and separate email service; OTPAuth local encrypted TOTP, QR; no purchased service. |
| D08 | Engineering proposal | 10-min flow, 5 attempts/stage, 8h session/20m idle, fresh 5-min enrollment; review before launch. |
| O01 | Open | Exact quorum per resolution/type and approved definition of denominator, abstention and tie policy. No defaults; rule reference required. |
| O02 | Open | Formal legal approval authority, electronic minutes validity, final signoff and archival versions; confirm bylaws. |
| O03 | Open | Timing/visibility of aggregate results for members. Named ballots admin only. |
| O04 | Open | Member invitation/contact verification/change, disable, recovery, director-only emergency approvals and admin TOTP requirement. |
| O05 | Open | Data processing, required residency, privacy, retention, erasure, backup, vendors and contracts; confirm with client/legal. Not a compliance claim. |
| O06 | Open | Costs, budget, hosting provider, domain/subdomain, SMS/WhatsApp sender/email integration, alert recipients. |
| O07 | Open | Brand fonts/assets/license and final UI approval; sample palette from master PRD only. |
| O08 | Open | Eligible changes after snapshot, effective authority for closing/cancellation, participation exports, formal decision status rules. |

## Added in 0.2.0 — engineering proposals, none is client approval
| ID | Status | Decision/context |
|---|---|---|
| D09 | Engineering proposal | Contact details, authenticator reset and administrator transfer never change directly. They use identity requests decided by a second person who is neither requester nor subject. Own contact change: OTP to the new channel, then administrator approval (another board member for the administrator). Reason: an administrator able to rewrite a member's phone and email could sign in and vote as that member. |
| D10 | Engineering proposal | On-behalf identity requests and administrator transfer stay non-executable until O04 is approved and its reference recorded in Settings (`policy.identity_recovery`). |
| D11 | Engineering proposal | Aggregate results stay hidden from members until O03 is approved and recorded (`policy.result_disclosure`). Named ballots never reach members either way. |
| D12 | Engineering proposal | While a poll is open the administration UI and exports show turnout only; named choices appear after closing. D04 (named votes available to administration) did not specify timing. RLS still permits the administrator role to read ballots. |
| D13 | Engineering proposal | No early closing. Closing depends only on server time and can be triggered by the worker or by any page view. Cancelling needs a reason and is impossible after the closing time. |
| D14 | Engineering proposal | Certification signs the computed result (SHA-256 of the snapshot) and changes nothing. Formal decisions are recorded only from a certified, approved result. Who may certify is still O02/O08. |
| D15 | Engineering proposal | Sensitive operations need proof of identity from the last 10 minutes: TOTP if enrolled, otherwise phone and email codes again. |
| D16 | Engineering proposal | `APP_STAGE=staging` lets an optimized build run on localhost or an https host whose first label contains "staging", with a permanent banner. `PRODUCTION_APPROVED` remains false and no login step is skipped. |
| D17 | Engineering proposal | RSVP answers reset when a meeting's time changes. Closing a meeting requires explicit attendance for every invitee. |
| D18 | Engineering proposal | Ledger corrections are one full reversing entry per original, followed by a new entry if needed. Amount-only entries are allowed (001 required a non-zero share quantity). |
| D19 | Engineering proposal | Session records are deleted 30 days after expiry or revocation, login flows after 1 day. Placeholder values until O05 sets retention. |
| D20 | Engineering proposal | IBM Plex Sans Arabic (SIL OFL 1.1) is self-hosted as the provisional font; O07 remains open. |
| O09 | Open | Whether TOTP or a passkey becomes mandatory for the administrator and board. Recommended; not enforced. SMS and email codes are not phishing-resistant. |
| O10 | Open | One-time recovery codes. Not implemented: they would be a single-person bypass of the two-person recovery rule. |
| O11 | Open | Dividends, share valuation and ownership percentage: source, approval and whether the denominator may be shown to members. Policy-gated screens now exist in 0.5.0; actual sources, method, authority, denominator visibility and any payment process remain unapproved. |
| O12 | Open | Proxy voting/attendance and weighted rules are not supported and were not assumed. |

## Added in 0.3.0 — engineering proposals, not vendor or client approval
| ID | Status | Decision/context |
|---|---|---|
| D21 | Engineering proposal | Private S3-compatible adapter alongside local storage; hybrid migration is offline, source retained. Explicit versioning, conservative orphan-only deletion. Provider, budget, region and retention remain O05/O06. |
| D22 | Engineering proposal | Separate versioned AES-GCM keyrings, backward-compatible decryption, owner-only offline rotation, retained keys for retained backups. No automated key deletion or KMS vendor selection. |
| D23 | Engineering proposal | Generic SMTP notification transport (separate from OTP) enabled only with explicit SMTP_APPROVED and database policy. WhatsApp requires separate environment approval. No account activated. |
| D24 | Engineering proposal | Backup manifest authenticated; complete private file backup needs offline verification, old unauthenticated restore requires explicit exception. |
| D25 | Engineering safeguard | Enforce existing board-only confidentiality on assignments and historical notices; publish minutes only via the existing exact-version approval poll; reserve contact verification budget before delivery. No change to approved voting rules. |

## Added in 0.4.0
| ID | Status | Decision/context |
|---|---|---|
| D26 | User-confirmed (hosting type only) | VPS (Ubuntu + Docker) selected. No vendor, region, public domain, purchase or production deployment approved. |
| D27 | Engineering proposal | Single-host staging stack: Caddy HTTPS, private PostgreSQL 16 TLS/SCRAM, role-separated web and worker, local encrypted volume, separate ClamAV; owner operations offline. Default to staging, generate secrets on host. |
| D28 | Engineering safeguard | Role/TLS/schema readiness, worker heartbeat, offline backup and review before migrations; no auto-production activation. Local storage/backup retention and offsite location remain O05/O06. |

## Added in 0.5.0 — engineering proposals, not new client approvals
| ID | Status | Decision/context |
|---|---|---|
| D29 | Engineering proposal | Policy `policy.portfolio_disclosure` is absent/false by default. Admin may record approved per-member, type/date/year-specific nominal SAR per share, valuation SAR per share, ownership percentage, or annual-period distribution amount, with a source/approval reference. Exact recorded values only; no payout, automatic aggregate calculation, ownership denominator, annual allocation or legal certificate generation. Each dated type/year root is unique; revised or withdrawn as a new linked immutable record. O11 stays open. |
| D30 | Engineering proposal | `policy.calendar_export` absent/false by default. After approval, a currently invited member can manually download a private, minimal calendar snapshot with generic title and times only. No external account, automatic sync or invite; an already downloaded file cannot be revoked, rescheduled or cancelled remotely. |
| D31 | Engineering safeguard | Member CSV statement export uses own identity regardless of admin rights, requires fresh proof, is logged and no-store. Legacy financial placeholders remain intact but runtime access is revoked. |
| D32 | Engineering proposal | Read-only staging health probe and optional, explicitly approved downtime backup cycle use an exclusive operator lock; no timer installed, destination or retention assumed. Release evidence checklist is structural only and cannot set flags or authorize production. O05/O06 remain open. |

## Added in 0.6.0 — engineering proposals / safe implementation choices
| ID | Status | Decision/context |
|---|---|---|
| D33 | Engineering proposal | Projects, investments, committees and goals tracked in institutional spaces, with task/milestone/contract/risk/KPI items; scope admin by default, board reading only for shared records when policy.institutional_workspace approved. Ordinary members do not receive institutional financial or contract data. Work assignments and committee entries limited to active board members; no new authority or changes to formal decisions. |
| D34 | Engineering safeguard | Admin changes need recent identity proof, optimistic revision and immutable before/after history; no hard deletion. Only the assigned board member can progress own shared task via narrow definer. Financial figures and metrics are manually recorded with reference, exact decimal checks, never derived returns or automatic payments. Private member files cannot be linked to institutional records. |
| D35 | Engineering proposal | Title-only current-session scoped search, private ideas via support, browser print PDF (not signed), optional local dark-theme preference and icon/manifest without service worker/push/offline private data; provisional mark/colors await O07. No external AI, electronic signing, messaging or paid integration. |
| D36 | Engineering safeguard | Separate unapproved production-plan configuration; VPS start and maintenance/upgrades require matching environment and explicit flags plus structurally complete private release evidence. No operator or business approval is inferred; no automatic production activation. |

## Email-first login (30 Dec 2026)
| ID | Status | Decision/context |
|---|---|---|
| D37 | User-confirmed | Email OTP first, then member chooses SMS or WhatsApp, followed by enrolled TOTP. No provider purchase, actual sends, merging or deployment without separately approved review. |
| D38 | Engineering safeguard | Retain phone as initial identifier, send only to stored registered contacts, reserve channel once, reject unapproved WhatsApp and require restart for changing channel. Independent login email daily budget defaults to 200. Keep signed-in step-up/contact-change contracts unchanged; migration 007 locks legacy incomplete challenges but preserves sessions. |

## Temporary authentication mode (31 Dec 2026)
| ID | Status | Decision/context |
|---|---|---|
| D39 | User-confirmed | Client requested postponing mobile and email verification until the company releases budget. An administrator creates each member's username, email and temporary password; members log in using username/password and can change their own username/password. This temporarily supersedes D01/D37 only when AUTH_MODE=password. Retain registered phone and email data, invite-only model, all roles and governance rules, and enrolled TOTP (D02). No live provider activation. |
| D40 | Engineering safeguards (review at acceptance) | Case-insensitive unique ASCII username 3–40 characters; password 15–128 characters, salted scrypt; temporary password expires in seven days and must change before a full session. Limit failures, revoke sessions/partial flows on credential changes, current password required, fresh proof for sensitive actions (TOTP when enrolled, otherwise password). No web-admin reset of a personalized password. Existing/imported members need initial credentials; owner-only offline administrator provisioning/recovery with documented identity approval. Contact verification disabled in password mode, no fake email/SMS or silent downgrade. |
| O13 | Open | Approve secure individualized handover, temporary-mode risk and recovery procedure, administrator/board TOTP requirement, and date/conditions for restoration of two external factors. Password-only authentication is weaker; administrator who knows initial credentials could impersonate before handover. No production authorization or approved recovery reference is inferred. |

## Technical operator (31 Dec 2026)
| ID | Status | Decision/context |
|---|---|---|
| D41 | User-confirmed (project owner) | Add a separate technical Super Admin account for initial client onboarding; it is not a shareholder, board member, director or voter. The corporate director remains exactly one existing board member account with one eligible vote. The technical operator creates the first director; the director creates subsequent members. Technical account can change own username, password and contact email. No real records or secrets in source. |
| D42 | Engineering safeguards (pending independent acceptance) | One owner-provisioned password-mode technical identity, null membership number and phone, separate technical status, no access to company data or governance writes. Mandatory enrolled TOTP for one-time director creation, fresh proof, temporary password expiry and forced rotation; no second director, transfer, impersonation, member reset or override of approved governance policies. After handover the technical account retains its own settings/security only. Tech contact email is not an authentication factor; member contact editing remains governed by O04/O13, deferred OTP. Technical access is unavailable in OTP mode until an explicitly reviewed future operator factor policy; never automatic fallback. Production gate is unchanged. |
