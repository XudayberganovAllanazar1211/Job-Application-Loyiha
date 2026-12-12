"""Production entry point: `gunicorn wsgi:app`.

Run a single gunicorn worker (threads are fine): registration codes, password-reset
codes and rate-limit buckets are kept in process memory, and SQLite expects one writer
process.
"""
import os

from werkzeug.middleware.proxy_fix import ProxyFix

from main import app as flask_app
from reminders import start_reminder_thread

# Hosts such as Railway put one proxy in front of the app. Trusting its X-Forwarded-For /
# X-Forwarded-Proto headers makes rate limits see real client IPs and request.is_secure
# reflect HTTPS. Set TRUSTED_PROXY_COUNT=0 when the app is exposed directly.
_trusted_proxies = int(os.environ.get("TRUSTED_PROXY_COUNT", "1") or 0)
if _trusted_proxies > 0:
    flask_app.wsgi_app = ProxyFix(flask_app.wsgi_app, x_for=_trusted_proxies, x_proto=_trusted_proxies)

start_reminder_thread()

app = flask_app
