"""FinJob backend entry point.

The application lives in focused modules:
  database.py          SQLite wrapper, schema and migrations
  core.py              Flask app, config, rate limits, e-mail, auth, notifications
  job_helpers.py       job validation, images and deadlines
  reminders.py         deadline reminders and expiry notices
  routes_*.py          HTTP routes grouped by area
  payments.py/payme.py payment routes (registered below)

Importing this module registers every route on `app`. Run it directly to start
the development server.
"""
from payments import register_payment_routes
from payme import register_payme_routes

from database import DB, QueryResult, db
from core import (
    CHAT_UPLOAD_DIR,
    JOB_UPLOAD_DIR,
    PORTFOLIO_UPLOAD_DIR,
    PROFILE_UPLOAD_DIR,
    _rate_buckets,
    _rate_lock,
    admin_audit,
    admin_required,
    app,
    auth,
    create_notification,
    enforce_block,
    pending_password_resets,
    pending_verifications,
    send_auth_code_email,
    send_email_code,
    token,
)
from job_helpers import MAX_DEADLINE_DAYS, MAX_JOB_IMAGE_DIMENSION, MAX_JOB_IMAGES

register_payment_routes(app, db, auth, admin_required, create_notification, admin_audit, enforce_block)
register_payme_routes(app, db, auth, create_notification, enforce_block, admin_required=admin_required)

# Route modules register their routes on `app` when imported.
import routes_moderation  # noqa: E402,F401
import routes_admin  # noqa: E402,F401
import routes_auth  # noqa: E402,F401
import routes_jobs  # noqa: E402,F401
import routes_chat  # noqa: E402,F401
import routes_profile  # noqa: E402,F401

from core import promote_configured_admins  # noqa: E402

# Accounts listed in FINJOB_ADMIN_EMAILS get the admin role (also re-checked on every login).
promote_configured_admins()


if __name__ == "__main__":
    from reminders import start_reminder_thread

    start_reminder_thread()
    app.run(debug=False, host="0.0.0.0", port=5000)
