# FinJob — final security and production review (14 December 2026)

Branch `feature/quiet-broadsheet-redesign`, base commit `0ad41b1`, plus uncommitted work. This
review re-checked the earlier fixes in `SECURITY_AUDIT.md` independently (reading the code
again, not trusting the earlier tests), looked for new problems, and tested against a
throwaway database. Passing tests do not prove the application is secure.

## Verdict: **READY FOR STAGING**

FinJob is fit for a staging deployment with test payment credentials. It is **not** ready
for production with real money until the points in "Before production" are done and a
human has verified Payme and Click in their official sandboxes.

---

## 1. Security problems discovered in this review

| # | Severity | Problem |
|---|----------|---------|
| R1 | High | **Removing a worker could delete a held payment.** `cancel_worker` checked for a held payment *outside* its transaction, then deleted payments with `status != 'paid'`. FinJob never uses the status `paid`, so the filter matched every status. If a Click `Complete` callback landed between the check and the delete, the held payment row was deleted while the escrow total kept the money. |
| R2 | Medium | **A worker could take a paid job at a price nobody had paid.** After a held payment was kept on a re-opened job, `/accept_job` did not compare the job's price with the held amount, and moved the payment to the new worker in a separate statement after taking the job. |
| R3 | Medium | **Withdrawals could pay out money Payme had already reversed.** A Payme deposit reversed *after* it was credited is flagged for review, but the balance is not debited. The new admin withdrawal queue did not show the flag, so an admin could pay that money out. |
| R4 | Low | **Login timing revealed which accounts exist.** Unknown usernames returned without a password-hash check, so they answered measurably faster. |

No new problems were found in authentication tokens, chat, proposal or portfolio ownership,
notifications, the Payme callback state machine, or the earlier fixes listed below.

## 2. Problems fixed in this review

- **R1:** `cancel_worker` now locks first (`BEGIN IMMEDIATE`), looks for a held payment inside
  the transaction, deletes only `pending`/`failed` payments, and stores the held amount as the
  job's agreed price. (`backend/routes_jobs.py`)
- **R2:** `/accept_job` takes the job and moves the held payment in one locked transaction, and
  refuses (`409`) when the job's price differs from the held amount. (`backend/routes_jobs.py`)
- **R3:** `POST /admin/withdrawals/<id>/approve` returns `409` while the user has a Payme deposit
  under review. Declining stays possible. The admin list returns `deposits_under_review` per
  request, and the admin tab shows a warning in place of the "Mark as paid" button.
  (`backend/payments.py`, `frontend/src/admin/AdminWithdrawals.jsx`)
- **R4:** Unknown accounts are checked against a dummy password hash. (`backend/routes_auth.py`)
- New messages exist in Uzbek, Russian and English (frontend and backend).

### Earlier fixes re-verified

| Area | Result |
|------|--------|
| E-mail change needs a code sent to the new address; admin e-mails cannot be claimed | Confirmed in code and by test |
| Admin escalation: role comes from the database on each admin request; `FINJOB_ADMIN_EMAILS` only matches verified addresses | Confirmed |
| Public profiles hide e-mail from other users | Confirmed via API on the isolated server |
| IDOR: proposals, chat, payments, receipts, withdrawals, portfolio, messages | Each checks the caller (spot-checked in code; seven cases exercised via API) |
| Withdrawals: locked reservation, once-only settlement, own-request block, decline returns money | Confirmed; concurrency test added |
| Click: signature includes `merchant_prepare_id`, prepare/complete pairing, error codes, once-only hold | Confirmed in code and by test (dummy secret) |
| Payme: signature check, amount/merchant/mode checks, once-only credit under lock, reversals flagged | Confirmed in code and by existing tests (mocked) |
| Duplicate payments: `UNIQUE(job_id)`, conditional `status='pending'` updates | Confirmed |
| Uploads: type/magic checks, metadata stripping, sandbox CSP, download for non-images | Confirmed |
| Rate limits on login, codes, withdrawals, public jobs | Confirmed |
| Admin routes all use `admin_required` | Confirmed (no admin route without it) |

## 3. Problems still remaining

| Risk | Severity | Recommendation |
|------|----------|----------------|
| **Payments not verified against official sandboxes** | High (for production) | Get Payme and Click sandbox credentials and run the full pay / cancel / duplicate-callback flows there before taking real money. `backend/payme_sandbox_check.py` exists for Payme. Not done here: no sandbox credentials are configured. |
| **Money stored as REAL (floating point)** | Medium | Amounts are rounded to 2 decimals at every write, and all amounts are whole UZS in practice, so no drift was observed. Migrate to integer tiyin columns in a planned, backed-up migration. Not done here: it rewrites every money column and needs approval. |
| **Codes and rate limits in memory** | Medium | Correct only with one process. Deployment already runs `gunicorn --workers 1 --threads 8` (`docs/DEPLOYMENT.md`, `backend/wsgi.py`). Keep that, or move codes and counters to the database or Redis before scaling out. A restart drops pending codes (users ask again). |
| **JWT in `localStorage`** | Medium | Any XSS would expose the token. No `dangerouslySetInnerHTML` or HTML sinks were found, React escapes output, and tokens expire in ≤24 h (default 12). The proper fix is an httpOnly, SameSite cookie with CSRF protection. That touches ~40 frontend call sites and every auth route, so it needs approval and its own release. |
| **Registration reveals whether an e-mail or username exists** | Low | Usernames are public anyway. For e-mail, answer "code sent" in all cases and e-mail the owner "you already have an account". Not done: it changes the sign-up UX and needs a new e-mail template. Password reset already answers the same way for unknown addresses. |
| Payme reversal after credit is flagged, not debited | Medium | By design (the money may be spent). Payouts are now blocked; an admin still has to resolve the deposit by hand. There is no admin "resolve" action yet. |
| Click DB failure answers `-9` | Low | Click then cancels the payment (the payer is refunded), so no money is lost; confirm the preferred code with Click support. |
| Commission read at release time | Low | Store the commission on the payment when it is held. |
| No pagination on `/jobs` and admin overview | Low | Performance risk as data grows. |
| Removing a worker deletes the job's chat | Low | Product decision; reports keep their own copies. |
| No admin "resolve deposit review" action | Low | Needed to clear R3 blocks without direct SQL. |

## 4. Financial system assessment

Requirement by requirement (code review plus tests on an isolated database):

- **Money cannot be added without a valid payment:** wallet balance rises only through
  - a signed Payme deposit (once per deposit, under lock),
  - escrow release to the worker,
  - refunds,
  - declined or cancelled withdrawals,
  - admin test top-ups, which are refused in production unless `FINJOB_ALLOW_ADMIN_TOPUP=1`.

  No client-supplied amount is trusted: job prices come from the database and deposit
  amounts are checked against Payme's signed data.
- **Duplicate callbacks cannot credit twice:**
  - Payme credits under `BEGIN IMMEDIATE`, with a status condition and a unique provider payment id.
  - Click moves `pending → held` with a conditional update.
  - Release and refund are conditional on `status='held'`.
- **No over-withdrawal:** the balance check and debit run in one locked transaction, with
  `balance >= amount` in the update. New test: three parallel 60,000 requests on a 100,000
  balance give exactly one success, and the balance, reservation and ledger agree.
- **Concurrent withdrawals:** serialized by `BEGIN IMMEDIATE` (SQLite allows one writer).
- **Admins cannot approve their own withdrawals:** `403`, tested.
- **Declined withdrawals return the money:** a ledger row `withdrawal_return` is written in
  the same transaction. Tested via API and unit test.
- **Every operation is recorded:**
  - wallet changes write `wallet_transactions` in the same transaction;
  - admin payout decisions write the admin audit log;
  - Payme callbacks write `wallet_deposit_events`;
  - escrow uses `platform_wallet.escrow_balance`, which is checked before it is decreased.

**Gap:** there is no automatic reconciliation report comparing the sum of user balances,
escrow and platform balance against the ledger. Add one before production.

## 5. Payme and Click verification status

- **Payme:** only verified against mocks and signed fixtures. Sandbox credentials are not configured; no
  request was sent to Payme. **Real provider verification is incomplete.**
- **Click:** checked against the published SHOP API rules, using a dummy secret in tests.
  Click is not configured in this environment; no request was sent to Click. **Real provider
  verification is incomplete.**

## 6. Test results

| Command | Result |
|---------|--------|
| `cd backend && <venv>/python -m unittest test_suite.py` | **152 tests, OK** (147 before this review; 5 new regression tests) |
| `cd frontend && npm test` | **99 pass, 0 fail** |
| `cd frontend && npm run lint` | **clean** |
| `cd frontend && npm run build` | **succeeds**, no size warning (main script 334.30 kB / 85.48 kB gzip) |
| API journey on the isolated server (`127.0.0.1:5055`, throwaway DB, codes to a log file) | **44 / 44 checks passed** |
| Translation key parity | Frontend 1,550 keys and backend 530 keys in each of uz/ru/en; none missing |

New regression tests, in `HardeningTests`:
- `test_taking_a_paid_job_after_a_price_edit_is_refused`
- `test_removing_a_worker_only_deletes_payments_that_took_no_money`
- `test_withdrawal_is_not_paid_while_a_deposit_is_under_review`
- `test_concurrent_withdrawals_cannot_overdraw`
- `test_unknown_login_takes_the_password_check_too`

The API journey covered:
- registration with e-mail code, login and wrong password;
- job creation; visitor view without coordinates;
- offers, offer acceptance and IDOR refusals (offers, chat, payment, withdrawal cancel, admin);
- chat and notifications;
- escrow payment, double payment, unsigned Click and Payme callbacks;
- release only after both sides finish, and no double release;
- over-withdrawal, withdrawal decline with refund;
- profile privacy, unverified e-mail change, bad token.

The browser check covered Payments, Home, Admin and Conversations at 390×844 in dark mode,
with no horizontal overflow and the Russian interface switched on.

**Not tested:** real payment providers, real e-mail delivery, Google sign-in end to end,
multi-worker deployment, load, and every page at every screen size.

## 7. Files changed in this review

- `backend/routes_jobs.py`: R1 and R2 fixes
- `backend/routes_auth.py`: R4 fix
- `backend/payments.py`: R3 fix
- `backend/locales/{uz,ru,en}/payments.json`: new message
- `backend/test_suite.py`: 5 regression tests
- `frontend/src/admin/AdminWithdrawals.jsx`: deposit-review warning
- `frontend/src/i18n/locales/{uz,ru,en}/admin.js`: new message
- `frontend/src/index.css`: warning style
- `FINAL_SECURITY_REVIEW.md`: this file

Earlier uncommitted work from the previous session is listed in `CHANGELOG.md` and `SECURITY_AUDIT.md`.

## 8. Git status

- Branch `feature/quiet-broadsheet-redesign`, HEAD `0ad41b1`.
- **Nothing committed, pushed, merged or deployed.**
- The pre-existing `frontend/package-lock.json` change is preserved and untouched.
- Untracked files:
  - `CHANGELOG.md`, `SECURITY_AUDIT.md`, `FINAL_SECURITY_REVIEW.md`
  - `frontend/src/admin/`, `frontend/src/profile/`
  - `backend/app.db.backup-before-admin`: a database backup made when an admin role was granted at the user's request. **Do not commit it.** Delete it or move it outside the repository.
- **Real database:** `backend/app.db` was not opened for writing during this review. Its
  SHA-256 is the same at the end as at the start.

## 9. Production deployment recommendations

**Before production (needs human approval):**
1. Run Payme and Click end to end in their official sandboxes. Then switch to live
   credentials stored only in the host's secret store.
2. Back up the database. The new `wallet_withdrawals` table is created automatically on the
   first start.
3. Set `FINJOB_ENV=production` and a strong `SECRET_KEY`. Keep `FINJOB_ALLOW_ADMIN_TOPUP`
   unset, `CORS_ORIGINS` restricted to the real site, and `PAYME_TEST_MODE` set explicitly.
4. Keep exactly one gunicorn worker until codes and rate limits move out of memory.
5. Write an admin procedure for paying withdrawals by hand: check payee details out of band,
   never by card number in notes. Use two different admins where possible.
6. Add a daily reconciliation check: user balances + escrow + platform balance against the ledger.
7. Plan the integer-money migration and the cookie-based session migration as separate,
   reviewed releases.
8. Run automated backups of the SQLite file, and consider PostgreSQL before real traffic.
