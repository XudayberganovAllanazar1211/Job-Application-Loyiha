# Changelog

## Unreleased — security and product hardening (December 2026)

Not yet committed or deployed. See `SECURITY_AUDIT.md` for the reasoning behind each security
change.

### Security
- E-mail changes now need a code sent to the new address (and the current password, unless
  the account signs in with Google). Closes a path to admin rights via `FINJOB_ADMIN_EMAILS`.
- Admin wallet top-ups are disabled in production unless `FINJOB_ALLOW_ADMIN_TOPUP=1`.
- Click `Complete` callback follows the SHOP API (prepare id in the signature, prepared-by
  check, error codes).
- Changing the worker on a paid job moves the payment to the new worker, or is refused if the
  price differs from the held amount.
- Public profiles no longer show other people's e-mail addresses.
- Chat photos are stripped of EXIF/GPS metadata; only images and PDFs open inline; sandbox CSP
  and no-store caching on attachments and portfolio documents.
- Portfolio image links must be FinJob uploads or `https://`.
- Per-IP cap on login attempts; rate limits on e-mail codes, withdrawals and public job reads.
- Users holding money cannot be deleted.
- Security headers in `frontend/vercel.json`.
- The backend test suite is hermetic (temporary database, `.env` ignored, secrets blanked).

### Added
- **Withdrawal requests.** Users request a payout from the Profile wallet, see its status
  and can cancel while it is pending. Admins get a *Withdrawals* tab with a pending count, mark
  requests paid or decline them with a reason. Endpoints: `GET/POST /wallet/withdrawals`,
  `POST /wallet/withdrawals/<id>/cancel`, `GET /admin/withdrawals`,
  `POST /admin/withdrawals/<id>/approve|reject`. `POST /wallet/withdraw` still works and now
  files a request.
- **Verified e-mail change** in the Profile page (`POST /profile/email/send-code`,
  `POST /profile/email/verify`).
- **Browse jobs without an account.** `/jobs` is public; responding, saving or messaging asks
  the visitor to sign in and brings them back to the same job.
- **Report a posting.** Any member can report the poster of an open job once.
- Skip-to-content link, keyboard navigation in the account menu, focus trap and Escape in the
  mobile menu, visible focus outlines.

### Changed
- Pages other than the landing page load on demand; the map library has its own chunk. The
  main script went from 628.79 kB (153.05 kB gzip) to 333.99 kB (85.40 kB gzip), measured
  with `npm run build`.
- Notification, presence and unread polling pause while the tab is hidden and back off after
  errors.
- The finance summary counts paid withdrawal requests and shows pending ones.
- Cancelling a worker on an unpaid job clears the negotiated price.
- Docs (`PRODUCT.md`, `PROJECT_ROADMAP.md`, `docs/PAYME_INTEGRATION.md`) no longer describe
  withdrawals as simulated.

### Database
- New table `wallet_withdrawals` with indexes, created with `CREATE TABLE IF NOT EXISTS` on
  startup. No existing table is changed or removed.

### Translations
- All new messages exist in Uzbek, Russian and English, in both backend and frontend catalogs.
