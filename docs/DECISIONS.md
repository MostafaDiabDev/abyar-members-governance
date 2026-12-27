# Decision registry
| ID | Status | Decision/context |
|---|---|---|
| D01 | User-confirmed | Invite-only; phone + separate email OTP required; SMS default chosen 27 Dec. |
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
| O11 | Open | Dividends, share valuation and ownership percentage: source, approval and whether the denominator may be shown to members. Tables exist, no screens. |
| O12 | Open | Proxy voting/attendance and weighted rules are not supported and were not assumed. |
