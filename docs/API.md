# API contract
Same-origin only. Mutations require `Origin` equal to `APP_ORIGIN` and an HttpOnly session cookie; there are no bearer tokens. Responses are `private, no-store`. No route accepts the acting member's identity from the client.

| Route | Input | Result |
|---|---|---|
| GET /api/auth/status | cookies | `{stage: start/phone/email/totp/complete}` |
| POST /api/auth/start | phone | `{stage:phone}` for known and unknown numbers alike |
| POST /api/auth/check | code | next stage; session cookie only on `complete` |
| POST /api/auth/restart, logout | {} | `{stage:start}` |
| POST /api/auth/enroll, confirm-enrollment | {}, code | QR and key; activation ends all sessions |
| POST /api/auth/stepup, stepup-check | {}, code | `{stage: totp/phone/email/done}`; never creates a session |
| POST /api/votes | pollId, optionId | `{ok:true}` once, otherwise 409 |
| POST /api/actions/:name | JSON, see AUTHORIZATION.md | `{ok:true, ...}` |
| POST /api/files | multipart: `file`, `purpose` = document/version/minutes, or `purpose=rescan` + `id` | `{id, versionId, version, scan}` (15 MB) |
| GET /api/files/:versionId | — | Decrypted attachment, if RLS allows and scan is clean |
| POST /api/imports/:kind | raw CSV/XLSX, `X-File-Name` | Preview with per-row errors; commit with `imports.commit` |
| GET /api/imports/:kind | — | Empty column template |
| POST /api/exports/:kind | `{id?}`; members, shares, audit, ballots, attendance | CSV |
| GET /api/health, ?ready=1 | — | Liveness; readiness checks the database |

Input shapes are the `input:` entry of each action. Date-times are Riyadh wall-clock `YYYY-MM-DDTHH:mm`; money is a decimal string.

## Errors
`{error: Arabic text, code, fields?}`. 400 validation, 401 no session, 403 role or origin, 404 absent **or not visible**, 409 state conflict, 413 size, 415 file type, 422 infected, 428 step-up needed (prove identity, then repeat the same request), 503 dependency unavailable. If a response is lost, reload before repeating: official transitions are not repeatable and duplicates are refused.
