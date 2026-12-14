"""Flask app, configuration, security headers, rate limiting, e-mail,
JWT auth, moderation blocks, notifications, audit log and upload folders."""

import datetime
import json
import jwt
import os
import secrets
import smtplib
import threading
import time
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from urllib.error import HTTPError, URLError
from urllib.request import Request as URLRequest, urlopen
from flask import Flask, jsonify, request
from flask_cors import CORS
from functools import wraps

from database import db
from i18n import request_lang, tr

# Tests set FINJOB_SKIP_DOTENV=1 so a developer's real .env (mail credentials, payment keys)
# can never leak into a test run.
if os.environ.get("FINJOB_SKIP_DOTENV") != "1":
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except ImportError:
        pass

app = Flask(__name__)
finjob_env = os.environ.get("FINJOB_ENV", "development").strip().lower()
is_production = finjob_env in {"production", "prod"}
raw_cors_origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://localhost:5174")
allowed_origins = [origin.strip().rstrip("/") for origin in raw_cors_origins.split(",") if origin.strip()]
if is_production and "*" in allowed_origins:
    raise RuntimeError("Production muhitida CORS_ORIGINS wildcard (*) bo‘lishi mumkin emas.")
# max_age lets browsers reuse the preflight answer (every request carries the X-Lang header).
CORS(app, resources={r"/*": {"origins": allowed_origins, "supports_credentials": False, "max_age": 600}})
secret_key = os.environ.get("SECRET_KEY", "").strip()
if not secret_key:
    if is_production:
        raise RuntimeError("Production muhitida SECRET_KEY environment o‘zgaruvchisi majburiy.")
    secret_key = secrets.token_hex(32)
    app.logger.warning("SECRET_KEY o‘rnatilmagan; development uchun vaqtinchalik kalit ishlatilmoqda.")
app.config["SECRET_KEY"] = secret_key
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024
try:
    app.config["JWT_TTL_HOURS"] = max(1, min(24, int(os.environ.get("JWT_TTL_HOURS", "12"))))
except (TypeError, ValueError):
    app.config["JWT_TTL_HOURS"] = 12


@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    if response.content_type and response.content_type.startswith("application/json"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
    if request.is_secure or os.environ.get("FORCE_HTTPS") == "1":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


# -------- RATE LIMITING --------
_rate_buckets = {}
_rate_lock = threading.Lock()
_RATE_LIMIT_RULES = {
    "/login": (10, 60),
    # Applied per IP across every username, on top of the per-username rule above.
    "/login#ip": (40, 300),
    "/auth/google": (10, 60),
    "/register/send-code": (3, 900),
    "/register/verify": (10, 900),
    "/forgot-password/send-code": (3, 900),
    "/forgot-password/reset": (10, 900),
    "/profile/email/send-code": (3, 900),
    "/profile/email/verify": (10, 900),
    "/message": (60, 60),
    "/report": (10, 600),
    "/rating": (20, 600),
    "/job": (20, 60),
    "/job/": (20, 60),
    "/favorites": (120, 60),
    "/profile/avatar": (5, 300),
    "/portfolio/upload": (5, 300),
    "/proposals/": (60, 60),
    "/portfolio/": (60, 60),
    "/wallet/withdraw": (10, 600),
    "/wallet/withdrawals": (10, 600),
    "/wallet/deposits": (10, 600),
    "/payments/create/": (10, 60),
    "/payments/dummy/": (10, 60),
    "/reverse-geocode": (20, 60),
    "/location-search": (60, 60),
    "/location-reverse": (30, 60),
    # Visitors without an account may browse jobs; keep scraping slow.
    "/jobs#public": (60, 60),
}


def _rate_limit_key(path):
    ip = request.remote_addr or "unknown"
    extra = ""
    if path.endswith("#ip"):
        return f"{path}:{ip}"
    payload = request.get_json(silent=True) or {}
    if path == "/login":
        extra = ":" + str(payload.get("username", "")).strip().lower()[:254]
    elif path in ("/register/send-code", "/register/verify", "/forgot-password/send-code", "/forgot-password/reset"):
        extra = ":" + str(payload.get("email", "")).strip().lower()[:254]
    return f"{path}:{ip}{extra}"


def _rate_limited(path):
    if path == "/login":
        # Per-IP cap first, so one address cannot try many usernames in parallel.
        blocked, retry_after = _rate_limited("/login#ip")
        if blocked:
            return blocked, retry_after
    rule = _RATE_LIMIT_RULES.get(path)
    if rule is None:
        rule = next((value for prefix, value in _RATE_LIMIT_RULES.items() if prefix.endswith("/") and path.startswith(prefix)), None)
    if rule is None:
        return False, 0
    limit, window = rule
    now = time.monotonic()
    key = _rate_limit_key(path)
    with _rate_lock:
        bucket = _rate_buckets.setdefault(key, [])
        cutoff = now - window
        while bucket and bucket[0] <= cutoff:
            bucket.pop(0)
        if len(bucket) >= limit:
            retry_after = max(1, int(window - (now - bucket[0])))
            return True, retry_after
        bucket.append(now)
        if len(_rate_buckets) > 5000:
            stale_cutoff = now - 3600
            stale_keys = [k for k, values in _rate_buckets.items() if not values or values[-1] < stale_cutoff]
            for stale_key in stale_keys[:1000]:
                _rate_buckets.pop(stale_key, None)
    return False, 0


@app.before_request
def apply_rate_limits():
    if request.method == "OPTIONS":
        return None
    if request.method in {"POST", "PATCH", "DELETE"}:
        blocked, retry_after = _rate_limited(request.path)
    elif request.method == "GET" and request.path in {"/reverse-geocode", "/location-search", "/location-reverse"}:
        blocked, retry_after = _rate_limited(request.path)
    elif (
        request.method == "GET"
        and (request.path == "/jobs" or request.path.startswith("/jobs/"))
        and not request.headers.get("Authorization")
    ):
        blocked, retry_after = _rate_limited("/jobs#public")
    else:
        blocked, retry_after = False, 0
    if blocked:
        response = jsonify({"msg": tr("core.too_many_requests")})
        response.status_code = 429
        response.headers["Retry-After"] = str(retry_after)
        return response
    return None

# -------- E-MAIL (SMTP) SOZLAMALARI --------
SMTP_SERVER = os.environ.get("MAIL_SERVER") or os.environ.get("SMTP_SERVER", "smtp.gmail.com")
try:
    SMTP_PORT = int(os.environ.get("MAIL_PORT") or os.environ.get("SMTP_PORT", "587"))
except (TypeError, ValueError):
    SMTP_PORT = 587
SMTP_USER = os.environ.get("MAIL_USERNAME") or os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("MAIL_PASSWORD") or os.environ.get("SMTP_PASSWORD", "")
SMTP_USE_TLS = str(os.environ.get("MAIL_USE_TLS", os.environ.get("SMTP_USE_TLS", "True"))).strip().lower() in {"1", "true", "yes", "on"}
SMTP_USE_SSL = str(os.environ.get("MAIL_USE_SSL", os.environ.get("SMTP_USE_SSL", "False"))).strip().lower() in {"1", "true", "yes", "on"}

# Brevo transactional e-mail over HTTPS. Used instead of SMTP when BREVO_API_KEY is set,
# for hosts that block outbound SMTP (Railway Trial/Hobby). MAIL_FROM must be a sender
# verified in Brevo (Settings > Senders, Domains & Dedicated IPs).
BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"
BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "").strip()
MAIL_FROM = (os.environ.get("MAIL_FROM") or SMTP_USER).strip()
MAIL_FROM_NAME = os.environ.get("MAIL_FROM_NAME", "").strip() or "FinJob"

pending_verifications = {}
pending_password_resets = {}
# user id -> {"email", "code", "attempts", "expiry"} for a verified e-mail change.
pending_email_changes = {}

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()


def send_auth_code_email(to_email, code, purpose="register"):
    # The e-mail follows the language of the request that asked for the code.
    lang = request_lang()
    kind = purpose if purpose in ("reset", "email_change") else "register"
    subject = tr(f"core.email.{kind}.subject", lang=lang)
    title = tr(f"core.email.{kind}.title", lang=lang)
    intro = tr(f"core.email.{kind}.intro", lang=lang)
    expiry_note = tr("core.email.expiry_note", lang=lang)

    text_body = (
        f"{intro}\n\n"
        f"{tr('core.email.code_line', lang=lang, code=code)}\n\n"
        f"{expiry_note} {tr('core.email.keep_secret', lang=lang)}"
    )
    html_body = f"""<!doctype html>
<html lang="{lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f5f1e8;font-family:Arial,sans-serif;color:#1d1c18;">
  <div style="max-width:560px;margin:32px auto;padding:0 16px;">
    <div style="background:#1f5c45;border-radius:16px 16px 0 0;padding:24px;color:#fffdf8;">
      <div style="font-size:24px;font-weight:800;">FinJob</div>
      <div style="margin-top:6px;opacity:.8;">{tr('core.email.tagline', lang=lang)}</div>
    </div>
    <div style="background:#fffdf8;border:1px solid #e3dccd;border-top:0;border-radius:0 0 16px 16px;padding:32px;">
      <h1 style="font-size:22px;margin:0 0 12px;">{title}</h1>
      <p style="font-size:15px;line-height:1.6;color:#3a3830;">{intro}</p>
      <div style="margin:26px 0;text-align:center;background:#edf3ee;border:1px solid #c8dccf;border-radius:12px;padding:20px;">
        <div style="font-size:12px;color:#6b675c;margin-bottom:8px;">{tr('core.email.code_label', lang=lang)}</div>
        <div style="font-size:34px;letter-spacing:8px;font-weight:800;">{code}</div>
      </div>
      <p style="font-size:13px;line-height:1.6;color:#6b675c;">
        {expiry_note}
      </p>
      <p style="font-size:13px;color:#9a9486;margin:24px 0 0;">{tr('core.email.automated', lang=lang)}</p>
    </div>
  </div>
</body>
</html>"""

    if BREVO_API_KEY:
        return _send_via_brevo(to_email, subject, text_body, html_body)

    msg = MIMEMultipart("alternative")
    msg["From"] = SMTP_USER
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Reply-To"] = SMTP_USER
    msg.attach(MIMEText(text_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        if not SMTP_USER or not SMTP_PASSWORD:
            app.logger.error("SMTP credentials sozlanmagan.")
            return False
        if SMTP_USE_SSL:
            server = smtplib.SMTP_SSL(SMTP_SERVER, SMTP_PORT, timeout=15)
        else:
            server = smtplib.SMTP(SMTP_SERVER, SMTP_PORT, timeout=15)
        with server:
            server.ehlo()
            if SMTP_USE_TLS:
                server.starttls()
                server.ehlo()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(SMTP_USER, [to_email], msg.as_string())
        return True
    except Exception as e:
        app.logger.exception("Email yuborishda xatolik yuz berdi: %s", e)
        return False


def _send_via_brevo(to_email, subject, text_body, html_body):
    if not MAIL_FROM:
        app.logger.error("MAIL_FROM sozlanmagan: Brevo uchun tasdiqlangan sender email kerak.")
        return False
    payload = {
        "sender": {"name": MAIL_FROM_NAME, "email": MAIL_FROM},
        "to": [{"email": to_email}],
        "subject": subject,
        "htmlContent": html_body,
        "textContent": text_body,
    }
    request_obj = URLRequest(
        BREVO_API_URL,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "api-key": BREVO_API_KEY,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urlopen(request_obj, timeout=15) as response:
            return 200 <= response.status < 300
    except HTTPError as e:
        detail = e.read(500).decode("utf-8", "replace") if e.fp else ""
        app.logger.error("Brevo email yuborilmadi: HTTP %s %s", e.code, detail)
        return False
    except (URLError, TimeoutError, OSError) as e:
        app.logger.error("Brevo bilan bog‘lanib bo‘lmadi: %s", e)
        return False


def send_email_code(to_email, code):
    return send_auth_code_email(to_email, code, "register")


# -------- JWT & AUTHORIZATION --------
def token(uid, role="user", token_version=0):
    now = datetime.datetime.now(datetime.timezone.utc)
    return jwt.encode(
        {
            "id": int(uid),
            "role": role,
            "ver": int(token_version),
            "iat": now,
            "exp": now + datetime.timedelta(hours=app.config["JWT_TTL_HOURS"]),
            "iss": "finjob",
            "aud": "finjob-client",
        },
        app.config["SECRET_KEY"],
        algorithm="HS256",
    )


def auth(f):
    @wraps(f)
    def w(*a, **k):
        t = request.headers.get("Authorization", "")
        parts = t.split()
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return jsonify({"msg": tr("core.auth.sign_in_required")}), 401
        try:
            d = jwt.decode(
                parts[1],
                app.config["SECRET_KEY"],
                algorithms=["HS256"],
                issuer="finjob",
                audience="finjob-client",
            )
            uid = int(d["id"])
            user = db.q("SELECT role, COALESCE(token_version,0), COALESCE(is_blocked,0) FROM users WHERE id=?", (uid,)).fetchone()
            if not user:
                return jsonify({"msg": tr("core.auth.session_invalid")}), 401
            if int(d.get("ver", -1)) != int(user[1] or 0):
                return jsonify({"msg": tr("core.auth.session_expired")}), 401
            request.uid = uid
            request.user_role = user[0] or "user"
            if request.user_role != "admin" and _active_block_row(request.uid, "full"):
                full_allowed = (
                    request.path == "/appeals"
                    or request.path == "/notifications"
                    or request.path == "/notifications/read"
                    or (request.path.startswith("/notifications/") and request.path.endswith("/read"))
                    or (request.path == "/profile" and request.method == "GET")
                    or request.path == "/logout"
                )
                if not full_allowed:
                    block = _active_block_row(request.uid, "full")
                    return jsonify({
                        "msg": tr("core.block.full_active", reason=block[3]),
                        "blocked": True,
                        "block_type": "full",
                        "block_id": block[0],
                        "reason": block[3],
                        "expires_at": block[6],
                    }), 403
        except (jwt.ExpiredSignatureError, jwt.InvalidTokenError, KeyError, TypeError, ValueError):
            return jsonify({"msg": tr("core.auth.session_invalid_or_expired")}), 401
        return f(*a, **k)

    return w


def optional_auth(f):
    """Like @auth when a token is sent (an invalid token is still refused); without one the
    request runs as a visitor with request.uid = None."""
    checked = auth(f)

    @wraps(f)
    def w(*a, **k):
        if request.headers.get("Authorization", "").strip():
            return checked(*a, **k)
        request.uid = None
        request.user_role = "guest"
        return f(*a, **k)

    return w


# -------- CONFIGURED ADMINS --------
# FINJOB_ADMIN_EMAILS is a comma-separated list of accounts that must have the admin role.
# Matching is by e-mail only: registration confirms the address with a code and Google
# sign-in confirms it at Google, so a username alone can never grant admin rights.
# The role is granted at startup and on every login; removing an address does not demote
# anyone (use the admin panel for that, after taking the address out of the list).
def configured_admin_emails():
    raw = os.environ.get("FINJOB_ADMIN_EMAILS", "")
    return {item.strip().lower() for item in raw.split(",") if item.strip()}


def promote_configured_admins(user_id=None):
    emails = sorted(configured_admin_emails())
    if not emails:
        return 0
    sql = (
        f"SELECT id FROM users WHERE lower(email) IN ({','.join('?' * len(emails))})"
        " AND COALESCE(role,'user') != 'admin'"
    )
    params = list(emails)
    if user_id is not None:
        sql += " AND id=?"
        params.append(int(user_id))
    promoted = [row[0] for row in db.q(sql, params).fetchall()]
    for uid in promoted:
        db.q("UPDATE users SET role='admin' WHERE id=?", (uid,)).close()
        app.logger.warning("FINJOB_ADMIN_EMAILS: user %s was given the admin role.", uid)
    return len(promoted)


def admin_required(f):
    @wraps(f)
    @auth
    def w(*a, **k):
        u = db.q("SELECT role FROM users WHERE id=?", (request.uid,)).fetchone()
        role = u[0] if u else "user"
        if role != "admin":
            return jsonify({"msg": tr("core.auth.admin_only")}), 403
        return f(*a, **k)

    return w


def rows(r, cols):
    return [dict(zip(cols, i)) for i in r]


def admin_audit(action, target_type="", target_id=None, details=""):
    try:
        db.q(
            """INSERT INTO admin_audit_log(admin_id,action,target_type,target_id,details,created_at)
               VALUES(?,?,?,?,?,?)""",
            (
                int(getattr(request, "uid", 0) or 0),
                str(action)[:120],
                str(target_type)[:40],
                target_id,
                str(details)[:2000],
                datetime.datetime.now(datetime.timezone.utc).isoformat(),
            ),
        ).close()
    except Exception:
        app.logger.exception("Admin audit log yozilmadi")


# Restriction types and the locale keys of their names. Use block_type_label() for the text:
# it follows the request's language.
BLOCK_TYPE_LABELS = {
    "full": "core.block_type.full",
    "chat": "core.block_type.chat",
    "job_creation": "core.block_type.job_creation",
    "job_accept": "core.block_type.job_accept",
    "proposal": "core.block_type.proposal",
    "rating": "core.block_type.rating",
    "withdrawal": "core.block_type.withdrawal",
}


def block_type_label(block_type, lang=None):
    """Name of a restriction type in the request's language (the raw type if unknown)."""
    key = BLOCK_TYPE_LABELS.get(block_type)
    return tr(key, lang=lang) if key else block_type


def _active_block_row(user_id, block_type=None):
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    if block_type:
        return db.q(
            """SELECT id,user_id,block_type,reason,duration_minutes,created_at,expires_at,active,created_by,lifted_at,lifted_by
               FROM user_blocks
               WHERE user_id=? AND active=1 AND block_type=?
                 AND (expires_at IS NULL OR expires_at>?)
               ORDER BY id DESC LIMIT 1""",
            (user_id, block_type, now),
        ).fetchone()
    return db.q(
        """SELECT id,user_id,block_type,reason,duration_minutes,created_at,expires_at,active,created_by,lifted_at,lifted_by
           FROM user_blocks
           WHERE user_id=? AND active=1
             AND (expires_at IS NULL OR expires_at>?)
           ORDER BY id DESC""",
        (user_id, now),
    ).fetchall()


def _block_payload(row):
    if not row:
        return None
    return {
        "id": row[0], "user_id": row[1], "block_type": row[2],
        "block_label": block_type_label(row[2]),
        "reason": row[3], "duration_minutes": row[4],
        "created_at": row[5], "expires_at": row[6], "active": bool(row[7]),
        "created_by": row[8], "lifted_at": row[9], "lifted_by": row[10],
    }


def enforce_block(block_type):
    if getattr(request, "user_role", "user") == "admin":
        return None
    block = _active_block_row(request.uid, "full") or _active_block_row(request.uid, block_type)
    if not block:
        return None
    label = block_type_label(block[2])
    if block[6]:
        message = tr("core.block.active", label=label, reason=block[3], until=str(block[6])[:16].replace("T", " ") + " UTC")
    else:
        message = tr("core.block.active_permanent", label=label, reason=block[3])
    return jsonify({
        "msg": message,
        "blocked": True,
        "block_type": block[2],
        "block_id": block[0],
        "reason": block[3],
        "expires_at": block[6],
    }), 403


def _ensure_user_blocked(user_id, block_type):
    return _active_block_row(user_id, "full") or _active_block_row(user_id, block_type)


def create_notification(user_id, notification_type, title, message, link="", i18n_key="", i18n_params=None):
    if not user_id:
        return
    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    db.q(
        "INSERT INTO notifications(user_id,type,title,message,link,created_at,i18n_key,i18n_params) VALUES(?,?,?,?,?,?,?,?)",
        (
            user_id, notification_type, title, message, link, now_time,
            i18n_key or "", json.dumps(i18n_params, ensure_ascii=False) if i18n_params else "",
        ),
    ).close()


def notify(user_id, notification_type, key, link="", **params):
    """Notification whose text comes from "<key>.title" and "<key>.message" in the locales.

    It is stored with its key and parameters and shown in the reader's language; the Uzbek
    text is stored too, for old clients and as a fallback.
    """
    create_notification(
        user_id,
        notification_type,
        tr(f"{key}.title", lang="uz", **params),
        tr(f"{key}.message", lang="uz", **params),
        link,
        i18n_key=key,
        i18n_params=params,
    )


def render_notification(row):
    """Row dict from the notifications table, with title/message in the request's language."""
    key = row.pop("i18n_key", "") or ""
    raw_params = row.pop("i18n_params", "") or ""
    if key:
        try:
            params = json.loads(raw_params) if raw_params else {}
        except ValueError:
            params = {}
        row["title"] = tr(f"{key}.title", **params)
        row["message"] = tr(f"{key}.message", **params)
    return row


def job_link(job_id):
    """Link that opens the Jobs page with this job selected."""
    return f"/jobs?job={int(job_id)}"


def notify_matching_users(job_id, job_title, creator_id):
    service_rows = db.q(
        """SELECT DISTINCT s.name
           FROM job_services js
           JOIN services s ON s.id = js.service_id
           WHERE js.job_id=? AND s.name IS NOT NULL AND TRIM(s.name)!=''""",
        (job_id,),
    ).fetchall()
    service_names = [str(row[0]).strip() for row in service_rows if row[0]]
    job = db.q("SELECT custom_service FROM jobs WHERE id=?", (job_id,)).fetchone()
    if job and job[0]:
        service_names.extend([item.strip() for item in str(job[0]).split(",") if item.strip()])
    if not service_names:
        return
    normalized_services = [item.casefold() for item in service_names]
    users = db.q("SELECT id, skills FROM users WHERE id!=? AND skills IS NOT NULL AND TRIM(skills)!=''", (creator_id,)).fetchall()
    for user_id, skills in users:
        user_skills = [item.strip().casefold() for item in str(skills).replace(";", ",").replace("\\n", ",").split(",") if item.strip()]
        matched = any(
            skill == service or (len(skill) >= 3 and len(service) >= 3 and (skill in service or service in skill))
            for skill in user_skills for service in normalized_services
        )
        if matched:
            notify(user_id, "matching_job", "core.notify.matching_job", job_link(job_id), title=job_title)


# -------- UPLOAD FOLDERS --------
# FINJOB_UPLOAD_DIR lets a host keep uploads on a persistent volume (e.g. /data/uploads).
UPLOAD_ROOT = os.environ.get("FINJOB_UPLOAD_DIR", "").strip() or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "uploads"
)

JOB_UPLOAD_DIR = os.path.join(UPLOAD_ROOT, "jobs")
os.makedirs(JOB_UPLOAD_DIR, exist_ok=True)

CHAT_UPLOAD_DIR = os.path.join(UPLOAD_ROOT, "chat")
os.makedirs(CHAT_UPLOAD_DIR, exist_ok=True)

PORTFOLIO_UPLOAD_DIR = os.path.join(UPLOAD_ROOT, "portfolio")
os.makedirs(PORTFOLIO_UPLOAD_DIR, exist_ok=True)

# -------- PROFILE PHOTO --------
PROFILE_UPLOAD_DIR = os.path.join(UPLOAD_ROOT, "profile_pictures")
os.makedirs(PROFILE_UPLOAD_DIR, exist_ok=True)


def _remove_stored_upload(url, prefix, base_dir):
    if not url or not isinstance(url, str) or not url.startswith(prefix):
        return
    relative = url[len(prefix):].lstrip("/")
    if not relative or "/" in relative or "\\" in relative:
        return
    root = os.path.abspath(base_dir)
    path = os.path.abspath(os.path.join(root, relative))
    try:
        if os.path.commonpath([root, path]) != root:
            return
    except ValueError:
        return
    if os.path.isfile(path):
        try:
            os.remove(path)
        except OSError:
            pass
