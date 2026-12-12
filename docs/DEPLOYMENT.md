# Deployment: Vercel (frontend) + Railway (backend)

The React frontend is a static Vite build on Vercel. The Flask backend runs on Railway, because it
keeps state on disk (SQLite database, uploaded images) and runs a background reminder thread, none
of which survive on Vercel's serverless functions.

## Backend on Railway

Code-side setup (already in the repo):

- `backend/wsgi.py`: production entry point. Wraps the app in `ProxyFix` (trusts `TRUSTED_PROXY_COUNT`
  proxies, default 1) so rate limits see real client IPs, and starts the reminder thread.
- `backend/railpack.json`: start command `gunicorn wsgi:app --workers 1 --threads 8`. Keep **one**
  worker: registration/reset codes and rate-limit buckets live in process memory, and SQLite wants a
  single writer process.
- `backend/.python-version`: Python 3.12 (same as CI).
- `backend/.railwayignore`: keeps `.env`, local databases and uploads out of `railway up`.

Railway-side setup (dashboard or CLI, not in the repo):

1. A service with its root at `backend/`, deployed with `railway up` from `backend/`.
2. A volume mounted at `/data`.
3. Variables:

   | Variable | Value |
   |---|---|
   | `FINJOB_ENV` | `production` |
   | `SECRET_KEY` | long random string (required in production) |
   | `PORT` | `8080` (the generated domain targets this port) |
   | `CORS_ORIGINS` | the Vercel URL, e.g. `https://finjob-delta.vercel.app` |
   | `FINJOB_DB_PATH` | `/data/app.db` |
   | `FINJOB_UPLOAD_DIR` | `/data/uploads` |
   | `TRUSTED_PROXY_COUNT` | `1` |
   | `FORCE_HTTPS` | `1` |
   | `GOOGLE_CLIENT_ID` | OAuth client ID (same as the frontend's) |
   | `BREVO_API_KEY` | Brevo API key (see e-mail below) |
   | `MAIL_FROM` | sender address verified in Brevo |
   | `MAIL_FROM_NAME` | `FinJob` |
   | `PAYME_ENABLED` | `0` until Payme is configured (see `PAYME_INTEGRATION.md`) |
   | `CLICK_RETURN_URL`, `PAYME_FRONTEND_RETURN_URL` | Vercel URL + `/jobs`, `/profile` |

### E-mail

Railway blocks outbound SMTP on the Trial and Hobby plans, so Gmail SMTP cannot send codes there.
When `BREVO_API_KEY` is set, `send_auth_code_email` uses Brevo's HTTPS API instead; without it the
SMTP settings (`MAIL_*`) are used, which is what local development does.

Brevo needs a verified sender (Settings > Senders, Domains & Dedicated IPs). A free address such as
gmail.com cannot be domain-authenticated, so Brevo rewrites the visible sender; mail is delivered but
may land in spam. A custom domain authenticated in Brevo fixes that.

### First admin

`create_admin.py` prompts for username, e-mail and password, so run it inside the container
(`railway ssh`, then `python create_admin.py`), not locally: a local run writes to the local database.

## Frontend on Vercel

- `frontend/vercel.json`: Vite framework preset plus a rewrite to `index.html`, so routes such as
  `/login` load directly.
- `frontend/.vercelignore`: keeps the local `.env` (which points at localhost) out of the upload.
- Production variables: `VITE_API_URL` (the Railway URL) and `VITE_GOOGLE_CLIENT_ID`. They are baked in
  at build time, so redeploy after changing them. Never put secrets in `VITE_*` variables: they ship
  to the browser.
- Deploy from `frontend/` with `vercel deploy --prod`.

## Google sign-in

Add the Vercel URL (e.g. `https://finjob-delta.vercel.app`) to the OAuth client's **Authorized
JavaScript origins** in Google Cloud Console. No redirect URI is needed (the button uses popup mode).

## Redeploying

Neither service is connected to GitHub yet, so pushes do not deploy. Run `railway up` in `backend/`
and `vercel deploy --prod` in `frontend/`, or connect both services to the repository.
