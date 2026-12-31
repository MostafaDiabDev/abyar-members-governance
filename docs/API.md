# API contract
Same-origin only. Mutations require `Origin` equal to `APP_ORIGIN` and an HttpOnly session cookie; there are no bearer tokens. Responses are `private, no-store`. No route accepts the acting member's identity from the client.

| Route | Input | Result |
|---|---|---|
| GET /api/auth/status | cookies | `{stage: start/email/channel/phone/totp/complete}` |
| POST /api/auth/start | phone | `{stage:email}` for known and unknown numbers alike |
| POST /api/auth/check | code | email proof → `{stage:channel,channels:[...]}`; phone proof → TOTP or complete; session cookie only on `complete` |
| POST /api/auth/channel | channel: sms or whatsapp | `{stage:phone}` only after verified email; one choice per challenge; unapproved WhatsApp rejected |
| POST /api/auth/restart, logout | {} | `{stage:start}` |
| POST /api/auth/enroll, confirm-enrollment | {}, code | QR and key; activation ends all sessions |
| POST /api/auth/stepup, stepup-check | {}, code | `{stage: totp/phone/email/done}`; never creates a session |
| POST /api/votes | pollId, optionId | `{ok:true}` once, otherwise 409 |
| POST /api/actions/:name | JSON, see AUTHORIZATION.md | `{ok:true, ...}` |
| POST /api/files | multipart: `file`, `purpose` = document/version/minutes, or `purpose=rescan` + `id` | `{id, versionId, version, scan}` (15 MB) |
| GET /api/files/:versionId | — | Decrypted attachment, if RLS allows and scan is clean |
| POST /api/imports/:kind | raw CSV/XLSX, `X-File-Name` | Preview with per-row errors; commit with `imports.commit` |
| GET /api/imports/:kind | — | Empty column template |
| POST /api/exports/:kind | `{id?}`; members, shares, disclosures, audit, ballots, attendance (admin); portfolio (own only, no id); calendar (own meeting id) | CSV or ICS; fresh identity, audit and private no-store |
| GET /api/health, ?ready=1 | — | Liveness; readiness checks the database |

Input shapes are the `input:` entry of each action. Date-times are Riyadh wall-clock `YYYY-MM-DDTHH:mm`; money is a decimal string.

## Errors
`{error: Arabic text, code, fields?}`. 400 validation, 401 no session, 403 role or origin, 404 absent **or not visible**, 409 state conflict, 413 size, 415 file type, 422 infected, 428 step-up needed (prove identity, then repeat the same request), 503 dependency unavailable. If a response is lost, reload before repeating: official transitions are not repeatable and duplicates are refused.

## 0.3.0 operational contract
`GET /api/health?ready=1` checks configuration and expected database schema without contacting external providers. Identity contact verification reserves before delivery; provider failure returns an Arabic retry/error response and consumes the attempt budget. Board-only task assignment returns `audience_mismatch`; direct minutes publication returns `minutes_publish_via_poll`; archive of linked evidence returns `document_in_use`. Document URLs and authorization are unchanged across storage backends; no public/presigned cloud URL is exposed.

## 0.6.0 additions
Actions: `institution.space_save`, `institution.item_save`, `institution.seat_save` admin + step-up; supply id and revision together on update. `institution.task_progress` board + own task/current parent scope; 409 stale/unavailable, refresh and retry only if authorized. Exports `institution-spaces` (all), `institution-items` and `institution-history` (workspace id) are administrator-only and audited. New `/search?q=...` is authenticated, dynamic, no-store and scoped to titles. `/manifest.webmanifest` and `/icons/*.png` contain only public installation metadata/assets; never credentials or records.

Login channel choices are returned only at the channel stage (including status after reload). A failed send requires a restart; no automatic fallback or alternate destination. Existing signed-in step-up and contact-change flows are unchanged.

## D39 temporary password authentication
When `AUTH_MODE=password`, GET /api/auth/status returns `authMode: "password"` with the flow stage. POST /api/auth/start accepts `{username,password}`; generic failure for incorrect, unregistered, suspended or expired credentials. Successful result is `totp`, `password_change` or `complete`; opaque flow/session tokens are issued only as HttpOnly cookies. POST /api/auth/check accepts the enrolled TOTP only. POST /api/auth/password-change accepts `{password,confirmPassword}` exclusively on a proven temporary-password flow, then creates a fresh full session. POST /api/auth/stepup-check accepts `{password}` when no TOTP; otherwise `{code}`. Existing OTP APIs refuse password mode and vice versa. Account mutation `account.change_credentials` uses `{currentPassword,newUsername?,newPassword?,confirmPassword?}` and returns `{relogin:true}` after revocation. Admin `members.create` adds `username,temporaryPassword` in password mode; `members.provision_credentials` accepts `{id,username,temporaryPassword}` only for existing active non-admin members not yet issued credentials. No credential values returned. Contact change verification is unavailable until the OTP service is enabled.
