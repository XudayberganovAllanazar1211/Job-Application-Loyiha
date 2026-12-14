# FinJob security audit — December 2026

This audit covers the `feature/quiet-broadsheet-redesign` branch at commit `0ad41b1` and the
uncommitted changes made on top of it. It is a code review plus automated and browser testing
in an isolated environment. It is not a penetration test, and FinJob should not be described
as "completely secure" because of it.

## Scope

- Backend: Flask app in `backend/` (auth, profile, jobs, proposals, chat, moderation, admin,
  wallet, escrow payments, Click and Payme callbacks, uploads, rate limiting, i18n errors).
- Frontend: React app in `frontend/src/` (routing, token handling, rendering of user content,
  upload previews, admin panel), plus `frontend/vercel.json`.
- Out of scope: hosting/infrastructure configuration, the production database, real payment
  providers, e-mail delivery, DNS/TLS, third-party dependencies beyond reading versions.

## Method

1. Read every backend route and the helpers they use, following data from request to SQL.
2. Checked authorization on each route (who may read or change what), money movements
   (who can raise or lower a balance, and whether it can happen twice), and file handling.
3. Compared the Click callback with Click's published SHOP API documentation.
4. Wrote regression tests for each fix (`backend/test_suite.py`, class `HardeningTests`).
5. Ran the app against a throwaway database and clicked through the main journeys.

The real `backend/app.db` was never opened for writing. Its SHA-256 was recorded before the
work and is unchanged afterwards. `backend/.env` values were not read or printed.

## Severity scale

- **Critical** — one user can take over other accounts or admin rights, or create money.
- **High** — money can be lost, duplicated or paid to the wrong person, or private data of
  many users leaks.
- **Medium** — a limited leak or abuse that needs extra conditions.
- **Low** — hardening, defence in depth, or resource issues.

## Findings that were fixed

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| 1 | Critical | `PUT /profile` let a signed-in user set any unused e-mail address without proving they own it. Accounts whose e-mail is in `FINJOB_ADMIN_EMAILS` are promoted to admin at every login, so anyone could claim a listed admin address that was not registered yet and become an admin. It also allowed squatting other people's addresses. | `PUT /profile` now refuses an e-mail change (`email_verification_required`). New `POST /profile/email/send-code` (needs the current password, except for Google accounts) and `POST /profile/email/verify` send a 6-digit, 10-minute, single-use code to the **new** address; 5 wrong tries cancel it; both are rate limited. |
| 2 | High | The admin top-up endpoint (`POST /admin/wallet/<id>`) could add balance in production; a compromised or careless admin account could create money. | Disabled in production unless `FINJOB_ALLOW_ADMIN_TOPUP=1` is set deliberately. |
| 3 | High | `POST /wallet/withdraw` subtracted money from the balance and recorded it as withdrawn, but nobody was told to pay it, so money vanished with no review. | Replaced by withdrawal **requests**: the amount is reserved under a database lock, an admin reviews it, then marks it paid (after sending the money outside FinJob) or declines it (money returns). Each request can be settled only once. Limits: 3 pending requests, a maximum amount, card numbers refused in notes, an admin cannot review their own request. Every step is written to the wallet ledger and the admin audit log. |
| 4 | High | The Click `Complete` callback did not follow the SHOP API: the signature ignored `merchant_prepare_id`, a payment could be completed without a matching `Prepare`, and cancelled or failed payments were not handled per the error codes. | Signature now includes `merchant_prepare_id`; it must equal the payment and come from the same `click_trans_id` that prepared it (`-6` otherwise); `error<0` marks the payment failed (`-9`); already-paid returns `-4`; cancelled/refunded returns `-9`; unknown action `-3`; missing fields `-8`. Covered by a test with a dummy secret. |
| 5 | High | Accepting a different worker while a payment was already held kept the old payee and the old amount, so escrow could be released to the wrong worker or at the wrong price. | The payee is moved to the new worker in the same transaction; if the offer price differs from the held amount the request is refused (`409`). |
| 6 | Medium | Public profiles returned every user's e-mail to any signed-in user (an operator-precedence bug made the privacy check a no-op). | E-mail is returned only to the profile owner and admins; the frontend hides the field otherwise. |
| 7 | Medium | Chat photos were stored as uploaded, including EXIF metadata such as GPS position. | JPEG/PNG/WebP photos are decoded and re-saved without metadata; files that cannot be decoded are refused. |
| 8 | Medium | All chat attachments were served inline. | Only images and PDFs are shown inline; other files download. Responses carry `Content-Security-Policy: sandbox` and `Cache-Control: private, no-store`. Portfolio documents are served the same way. |
| 9 | Medium | Portfolio image links accepted any string (for example `javascript:` or plain `http:` addresses). | Only empty values, FinJob's own `/uploads/portfolio/<file>` paths and `https://` links are accepted, on create and on edit. The 3-item limit is enforced on the JSON route too. |
| 10 | Medium | Login attempts were limited per username, so one address could try many usernames. | An additional per-IP limit (40 attempts per 5 minutes) applies before the per-account limit. |
| 11 | Medium | An admin could delete a user who still had wallet money or a pending withdrawal, losing the money. | Refused with `409` until the balance is settled. |
| 12 | Low | Oversized "decompression bomb" images caused an unhandled server error. | Caught and answered with a normal validation error. |
| 13 | Low | Replaced avatars stayed on disk forever. | The previous avatar file is removed when a new one is saved. |
| 14 | Low | Cancelling a worker on an unpaid job kept the negotiated price, which then applied to the next worker. | The price is cleared unless a payment is already held. |
| 15 | Low | The static site sent no clickjacking or MIME-sniffing headers. | `vercel.json` now sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`. |
| 16 | Low | The backend test suite loaded `backend/.env` and used paths next to the real database. | The suite now runs in a temporary folder with `FINJOB_SKIP_DOTENV=1`, its own database and upload folder, and blank secrets. |

## New public surface added during this work

- `GET /jobs` and `GET /jobs/<id>` now answer visitors who are not signed in, so people can
  browse before registering. Visitors only see open, unexpired jobs; map coordinates and
  worker details are removed; responses are `Cache-Control: no-store`; requests are rate
  limited per IP (60 per minute). A request with an invalid token still gets `401`.
- `POST /report` lets a signed-in member report the poster of an open job once (while the
  first report is still open).

## Remaining risks (not fixed)

- **Token storage:** the JWT is kept in `localStorage`, so any XSS would expose it. React
  escaping and the rules above reduce the chance, but an httpOnly cookie would be safer.
- **Single-process state:** verification codes and rate-limit counters live in memory. They
  are lost on restart and do not work across several gunicorn workers or servers. Run one
  worker or move them to Redis/the database before scaling.
- **Account enumeration:** registration says whether a username or e-mail is taken, and login
  timing can differ between unknown and known accounts.
- **Money stored as REAL (floating point):** balances and amounts should become integer tiyin.
- **Commission at release time:** the commission percentage is read when escrow is released,
  so an admin change affects jobs already paid for.
- **E-mail change notifications:** the old address is not told that the e-mail changed, and a
  Google-account user can change e-mail with only a valid session (no password exists).
- **Visitors see creator names** on public job listings.
- **No pagination** on `GET /jobs` and the admin overview; large datasets will be slow.
- **Removing a worker deletes the job chat history.**
- **Withdrawals are paid by hand:** there is no automatic card payout; admins must check the
  payee details out of band.
- **Payme and Click** were verified only against mocks/dummy secrets, never the providers'
  sandboxes, because no sandbox credentials were available.

## Database change to know about

`backend/database.py` now creates a `wallet_withdrawals` table and two indexes with
`CREATE TABLE IF NOT EXISTS`. Nothing is dropped or rewritten, but the table **will be created
in the real `app.db` the next time the real server starts**. Back the database up first, as
with any deployment.

## Tests performed

- `cd backend && python -m unittest test_suite.py` — 147 tests, all passing (129 before the
  work; 18 new tests in `HardeningTests`).
- `cd frontend && npm test` — 99 tests passing (95 before).
- `cd frontend && npm run lint` — no errors or warnings.
- `cd frontend && npm run build` — succeeds with no chunk-size warning.
- Browser, on an isolated backend (port 5055, throwaway database, codes written to a log
  file instead of e-mail) and Vite (port 5180):
  - visitor browses jobs, is sent to sign-in by "Send an offer", and returns to the same job;
  - member reports an open posting;
  - withdrawal form refuses a card number, files a valid request, shows it as in review, and
    the ledger shows the reservation;
  - admin sees the pending badge and marks the request paid;
  - e-mail change with password, code from the log, and the new address shown afterwards;
  - checked at 1440×900, 800×900, 390×844 and 360×800, in light and dark mode, with no
    horizontal overflow.

## Not tested

- Real Payme, Click or e-mail providers (no sandbox credentials; mocked instead).
- Google sign-in end to end (needs a real Google client ID).
- Behaviour with several server workers.
- Load and performance under real traffic.
- Every page at every viewport: only the pages listed above were checked in the browser.
