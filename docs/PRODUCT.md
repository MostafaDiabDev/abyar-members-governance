# Product specification — implementation baseline
Sources: Abyar_Master_PRD_V1.0.docx (17 Dec 2026); Abyar_Client_Scope_No_Signature.pdf; client identity/portal PDF (13 pp.) and three screenshots; explicit decisions in conversation, including 27 Dec addition of authenticator and permission to choose SMS/WhatsApp. Prior client document is for review, not signed or proven approved. No personal data or financial example values are production facts.

## Purpose and audience
Private portal independent of existing public marketing website; 17 initial members (12 ordinary, 4 other board members, 1 general manager also on board), expandable without hard-coding counts. Arabic RTL, mobile-friendly. MVP prioritizes governance and reliability over feature count.

## Requirements and route map
| Requirement family | Member route | Admin route | Contract |
|---|---|---|---|
| FR-A01–08 | /login, /profile, /security | /admin/members, /admin/imports, /admin/security | Pre-register member number, name, phone, email, status, joined date and cumulative roles. No public signup. Excel preview/duplicate validation/row errors before commit. Disable/enable, revoke sessions; contact change via verified request, privileged approval, notice to old channels and audit, no direct profile mutation. |
| FR-D01–02 | /dashboard | /admin | Upcoming invited meetings, outstanding votes and minute approvals, membership and holdings, announcements, relevant documents. Admin counts/participation/alerts; no invented KPIs. |
| FR-V01 onward | /polls, /polls/:id | /admin/polls | Survey, official decision, exact version minute approval. Draft title/body, attachments, options, audience ALL or BOARD, dates. Publish once with snapshot and immutable rule; one vote, visible named ballot administration, own answer member. Close automatically by server time, immutable final tally, exports audited. |
| FR-M | /meetings | /admin/meetings | Calendar and meeting detail, audience, schedule/place/link, agenda, invitations, reminders; optional private manual ICS snapshot (not external integration); accept/decline separate from actual attendance. Cancel with reason; preserve history. |
| FR-G | /minutes | /admin/minutes | Meeting-linked minute versions and files, publish exact version for approval, decision record and execution status; changes make a new version, not overwrite. |
| FR-S01–04 | /portfolio | /admin/shares | Personal shares, contribution ledger and own CSV statement; optional per-member dated nominal/valuation/ownership/distribution disclosures with approved references, year for distributions, no calculation or denominator exposure; private uploaded certificates; admin ledger + export. |
| FR-C | /documents, /news, /notifications | /admin/documents, /admin/news | Private versioned documents, scopes all/board/owner, announcements; internal/email notifications and dedupe. |
| FR-OPS | /profile | /admin/audit, /admin/settings | Audit, import/export, support requests, security settings, backups and operational reporting. |

## Permissions
| Action | Member | Board | General manager (board + administrator) |
|---|---|---|---|
| Own profile/portfolio | Yes | Yes | Yes |
| Read another member's portfolio | No | No | Administrative, logged |
| General survey/decision | Eligible only | Eligible only | Eligible only; same single vote |
| Board-only poll/meeting/document | No | Eligible/invited/scoped | Yes as admin + eligible as voter |
| Named ballots | Own choice | Own choice | Named results for administration |
| Create, publish, cancel poll | No | No | Yes; no changing published poll or ballots |
| Administer meetings/minutes | No | No | Yes; approval not equivalent to editing role |
| Attend/respond/approve | Invited/eligible | Invited/eligible | Invited/eligible |
| Edit shares/members and export | No | No | Yes; audit and fresh verification |
| Audit/permissions/settings | No | No | Yes; recovery outside single-person control |

## Business rules
1. Active members only; board roles checked at request time. Snapshot eligible IDs on publication; membership changes don't silently rewrite snapshot. Disabled or removed board member loses current access; how an alternate electorate is treated is open.
2. Poll stages draft → published (scheduled/open according to opens/closes timestamps) → closed/cancelled. A published poll's audience, content, options, electorate and rules are frozen. Correct mistakes by cancellation and explicit new poll, with reason. No deletion or manual outcome editing.
3. Surveys allow custom single-choice options; official choices yes/no/abstain as configured. Quorum and abstention treatment must be approved, versioned and attached before publication. Strict majority valid yes/no: yes > no; tie not auto-approved. Insufficient quorum -> no_quorum even when yes exceeds no. Result disclosure to members pending; named ballots never visible to peers.
4. Meeting invitations and attendance distinct. Minutes exact content hash/version approved via eligible vote; revision creates new version and potentially new poll. Formal legal effect/authorized signoff not established by software alone.
5. Money in SAR decimal; quantity integral. No negative balances; check ledger totals under lock before writing. No fictitious valuation or percentage. No payment/trading/transfer.
6. Append audit for access-changing and official actions with actor, type, entity, UTC timestamp and safe metadata; log no secrets. Exports audited and limited.
7. Move notification sends to durable outbox; failure cannot lose primary transaction. Internal and registered email are planned; no sensitive vote/share content in messages.
8. All scheduling in UTC; presentation Asia/Riyadh, Arabic dates with explicit Gregorian calendar where appropriate.

## User journeys
**Temporary login (D39):** administrator registers member username, contact data and temporary password → member enters username/password → enrolled TOTP if present → mandatory new password on initial login → session; member can change own username/password from profile, with current password/recent proof and session revocation. No public registration, no external verification in this mode.

**Future OTP login (preserved, inactive in password mode):** registered phone as identifier → registered email code → member selects SMS or approved WhatsApp → phone code → if enrolled TOTP → session; otherwise no application access. Cancel/restart on expired challenge, no bypass. Authenticator enrollment starts after fresh full login → scan QR or manual key → confirm app code → revoke all sessions → next login requires all three. Loss of factor goes to verified manual recovery.
**Member:** dashboard → scoped poll list → detail/eligible → single choice → review/confirm → receipt/own choice. No edit vote. Meetings → agenda/invitation → RSVP → approved minutes as scoped. Portfolio → personal current and statement.
**Manager:** manage member → verify/import preview → confirm; create draft poll → set audience/rules → preview snapshot → publish transaction → monitor → close tally → approved decision with immutable evidence. Create meeting → invitations → attendance → minute draft/version → approval poll → result/archive. Maintain holdings via append-only ledger with reference. Admin mode does not create a second identity.

## Design brief
Primary #214B59, secondary #168579, accent #B7A96C, supporting #839C55, background #F6F8FA, surface #FFFFFF, ink #172B35, border #E2E8ED. Arabic-first, right sidebar, system fallback font pending brand font license (IBM Plex Sans Arabic or DIN Next Arabic). Desktop 1440 / tablet 768 / mobile 390, 4/8 spacing, clear focus/contrast, errors and states, no decorative noise. Current UI is functional foundation, not approved design.

## Phase 2 extension (0.6.0 engineering scope)
FR-I01: administrative projects/investments, committees and strategic goals with typed spaces, owner, dates, progress, financial figures only when explicitly documented. FR-I02: task/milestone, contract, risk level and KPI tracking; optional published non-private document reference, editable administration fields with optimistic revision and immutable history, active board assignee can progress own shared task only. FR-I03: executive counts, authorized title search, private suggestions, print-to-PDF personal statement, dark theme and install metadata. No new official authority, payments, automated calculations, real policy or external model. Admin-only by default; board sharing requires recorded approval. Ordinary member suggestions use private support.

## Future phases, not delivered
Further Phase 2: full asset register/accounting cash-flow, accounting integrations, specific food-city workflows, detailed 100-day plans and Excel imports for institutional records need approved detailed requirements. Core workspaces and manually recorded sourced fields are implemented in 0.6.0. Phase 3: community/idea bank/deals/opportunities/personal messaging/knowledge hub, integrations including potential Nafath/e-sign and accounting. No real share trading, payments, financial advice or legal signing without a separately approved scope.

FR-A09: The technical operator is a separate non-member account to bootstrap the first director from a dedicated setup page. It can edit its own account and activate TOTP; it cannot view corporate records or participate in governance. The first director must be an actual board member and takes over all member management. No second corporate director or zero-factor setup allowed.
