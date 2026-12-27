# API contract (implemented)
All requests same-origin; mutations require Origin equal APP_ORIGIN and application/json. Cookie only, never bearer from client. Generic failures; no contact enumeration in response. Return no-store. All paths require configured runtime (even status).
| Route | Input | Success |
|---|---|---|
| GET /api/auth/status | flow/session cookie | {stage: start/phone/email/totp/complete} |
| POST /api/auth/start | phone | {stage:phone}, flow cookie |
| POST /api/auth/check | code (6-digit string) | {stage:email/totp/complete}, full session only on complete |
| POST /api/auth/restart | {} | {stage:start}, clear/invalidate flow |
| POST /api/auth/logout | {} | {stage:start}, revoke full session and flow |
| POST /api/auth/enroll | fresh full session, {} | {secret,qr} (only pending enrollment) |
| POST /api/auth/confirm-enrollment | code | {stage:start}, activate TOTP, revoke sessions |
| POST /api/votes | pollId, optionId | {ok:true} once, unauthenticated/ineligible/closed/duplicate denied |
Auth invalid/expired responses 400, forbidden origin 403, large payload 413, unavailable provider/config 503; vote generic conflict 409. Never show provider error body. User can recover ambiguous vote request by reading own choice; duplicate vote is not accepted.
Future routes (not implemented): admin members/imports/role/contact review, poll publication/close/results, meetings/RSVP/attendance, minutes versions/approvals, share ledger, private documents, announcements and notifications. Define inputs, permission, transaction, audit, and errors before implementation; never create placeholder mutation routes returning fake success.
