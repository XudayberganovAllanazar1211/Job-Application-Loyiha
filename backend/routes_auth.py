"""Login, registration, Google sign-in, password reset and logout."""

import datetime
import json
import re
import secrets
import sqlite3
from flask import jsonify, request
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request as URLRequest, urlopen
from werkzeug.security import check_password_hash, generate_password_hash

from database import db
from i18n import tr
from core import (
    GOOGLE_CLIENT_ID,
    app,
    auth,
    pending_password_resets,
    pending_verifications,
    promote_configured_admins,
    send_auth_code_email,
    send_email_code,
    token,
)

# -------- AUTH --------
def issue_user_token(user_id):
    promote_configured_admins(user_id)
    role_row = db.q("SELECT role, COALESCE(token_version,0) FROM users WHERE id=?", (user_id,)).fetchone()
    user_role = role_row[0] if role_row and role_row[0] else "user"
    token_version = int(role_row[1] if role_row else 0)
    return token(user_id, role=user_role, token_version=token_version), user_role


def verify_google_credential(credential):
    if not GOOGLE_CLIENT_ID:
        return None, tr("auth.google.not_configured")

    try:
        request_obj = URLRequest(
            "https://oauth2.googleapis.com/tokeninfo?" + urlencode({"id_token": credential}),
            headers={"Accept": "application/json"},
        )
        with urlopen(request_obj, timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError):
        return None, tr("auth.google.check_failed")

    if payload.get("aud") != GOOGLE_CLIENT_ID:
        return None, tr("auth.google.wrong_app")
    if payload.get("iss") not in {"accounts.google.com", "https://accounts.google.com"}:
        return None, tr("auth.google.untrusted")
    if str(payload.get("email_verified", "")).lower() != "true":
        return None, tr("auth.google.email_not_verified")

    email = str(payload.get("email", "")).strip().lower()
    sub = str(payload.get("sub", "")).strip()
    if not email or not sub:
        return None, tr("auth.google.incomplete")
    return payload, None


def make_google_username(email):
    base = re.sub(r"[^A-Za-z0-9_.-]", "", email.split("@", 1)[0])[:24] or "googleuser"
    username = base
    suffix = 1
    while db.q("SELECT id FROM users WHERE username=?", (username,)).fetchone():
        suffix_text = str(suffix)
        username = (base[:32-len(suffix_text)-1] + "_" + suffix_text)
        suffix += 1
    return username


@app.route("/auth/google", methods=["POST"])
def google_auth():
    d = request.json or {}
    credential = str(d.get("credential", "")).strip()
    if not credential:
        return jsonify({"msg": tr("auth.google.no_credential")}), 400

    google_user, error = verify_google_credential(credential)
    if error:
        return jsonify({"msg": error}), 400

    email = google_user["email"].lower()
    google_sub = google_user["sub"]
    existing = db.q(
        "SELECT id, role, auth_provider, google_sub FROM users WHERE google_sub=? OR lower(email)=?",
        (google_sub, email),
    ).fetchone()

    if existing:
        if existing[3] != google_sub:
            return jsonify({"msg": tr("auth.google.email_has_password")}), 409
        access_token, user_role = issue_user_token(existing[0])
        return jsonify({"token": access_token, "role": user_role})

    first_name = str(google_user.get("given_name", "")).strip()[:100]
    last_name = str(google_user.get("family_name", "")).strip()[:100]
    username = make_google_username(email)
    picture = str(google_user.get("picture", "")).strip()[:1000]
    random_password = generate_password_hash(secrets.token_urlsafe(32))
    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    try:
        db.q(
            """INSERT INTO users(
                username,password,first_name,last_name,birthday,email,bio,skills,
                created_at,average_rating,role,avatar_url,auth_provider,google_sub
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                username,
                random_password,
                first_name or username,
                last_name,
                "",
                email,
                "",
                "",
                now_time,
                0.0,
                "user",
                picture,
                "google",
                google_sub,
            ),
        )
        new_user = db.q("SELECT id FROM users WHERE google_sub=?", (google_sub,)).fetchone()
        access_token, user_role = issue_user_token(new_user[0])
        return jsonify({"token": access_token, "role": user_role})
    except sqlite3.IntegrityError:
        return jsonify({"msg": tr("auth.google.account_exists")}), 409


_DUMMY_PASSWORD_HASH = generate_password_hash(secrets.token_urlsafe(32))


@app.route("/login", methods=["POST"])
def login():
    d = request.json or {}
    username_or_email = str(d.get("username", "")).strip()
    login_email = username_or_email.lower()
    password = str(d.get("password", ""))

    if not username_or_email or not password:
        return jsonify({"msg": tr("auth.login.missing")}), 400
    if len(username_or_email) > 254:
        return jsonify({"msg": tr("auth.login.too_long")}), 400

    if len(password) < 8 or len(password) > 256:
        return jsonify({"msg": tr("auth.password_length")}), 400

    u = db.q(
        "SELECT id, password, role, auth_provider FROM users WHERE username=? OR lower(email)=?",
        (username_or_email, login_email),
    ).fetchone()
    if u and u[1]:
        password_ok = check_password_hash(u[1], password)
    else:
        # Spend the same time on unknown accounts so response timing does not reveal which exist.
        check_password_hash(_DUMMY_PASSWORD_HASH, password)
        password_ok = False
    if password_ok:
        access_token, user_role = issue_user_token(u[0])
        return jsonify({"token": access_token, "role": user_role})
    return jsonify({"msg": tr("auth.login.failed")}), 401


# 1-QADAM: Emailga tasdiqlash kodini yuborish
@app.route("/register/send-code", methods=["POST"])
def send_code():
    d = request.json
    if not d:
        return jsonify({"msg": tr("auth.register.no_data")}), 400

    req = ["username", "password", "first_name", "last_name", "birthday", "email"]
    for i in req:
        if i not in d or not str(d[i]).strip():
            return jsonify({"msg": tr(f"auth.register.required.{i}")}), 400

    username = str(d["username"]).strip()
    email = str(d["email"]).strip().lower()
    password = str(d["password"])
    first_name = str(d["first_name"]).strip()
    last_name = str(d["last_name"]).strip()
    birthday = str(d["birthday"]).strip()

    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", username):
        return jsonify({"msg": tr("auth.register.username_invalid")}), 400

    if len(password) < 8 or len(password) > 256:
        return jsonify({"msg": tr("auth.password_length")}), 400

    if len(first_name) > 100 or len(last_name) > 100 or len(birthday) > 32:
        return jsonify({"msg": tr("auth.register.too_long")}), 400

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
        return jsonify({"msg": tr("auth.email_invalid")}), 400

    exists_u = db.q("SELECT id FROM users WHERE username=?", (username,)).fetchone()
    if exists_u:
        return jsonify({"msg": tr("auth.register.username_taken")}), 400

    exists_e = db.q("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    if exists_e:
        return jsonify({"msg": tr("auth.register.email_taken")}), 400

    code = str(secrets.randbelow(900000) + 100000)
    email_key = email
    now_dt = datetime.datetime.now()
    expired_keys = [key for key, value in pending_verifications.items() if now_dt > value.get("expiry", now_dt)]
    for key in expired_keys:
        pending_verifications.pop(key, None)
    if email_key not in pending_verifications and len(pending_verifications) >= 5000:
        return jsonify({"msg": tr("auth.register.busy")}), 503

    pending_verifications[email_key] = {
        "code": code,
        "attempts": 0,
        "data": {**d, "email": email_key, "username": username, "password": generate_password_hash(password)},
        "expiry": datetime.datetime.now() + datetime.timedelta(minutes=10),
    }

    if not send_email_code(email_key, code):
        pending_verifications.pop(email_key, None)
        return jsonify({"msg": tr("auth.register.email_failed")}), 502
    return jsonify({"msg": "ok", "info": tr("auth.register.code_sent")})


# 2-QADAM: Kodni tasdiqlab ro'yxatdan o'tkazish
@app.route("/register/verify", methods=["POST"])
def verify_code():
    d = request.json
    if not d or "email" not in d or "code" not in d:
        return jsonify({"msg": tr("auth.verify.missing")}), 400

    email = str(d["email"]).strip().lower()
    code = str(d["code"]).strip()

    if email not in pending_verifications:
        return jsonify({"msg": tr("auth.verify.not_requested")}), 400

    record = pending_verifications[email]

    if datetime.datetime.now() > record["expiry"]:
        del pending_verifications[email]
        return jsonify({"msg": tr("auth.code_expired")}), 400

    if not code.isdigit() or len(code) != 6:
        record["attempts"] += 1
        if record["attempts"] >= 5:
            del pending_verifications[email]
            return jsonify({"msg": tr("auth.too_many_attempts")}), 429
        return jsonify({"msg": tr("auth.code_wrong")}), 400

    record["attempts"] += 1
    if not secrets.compare_digest(record["code"], code):
        if record["attempts"] >= 5:
            del pending_verifications[email]
            return jsonify({"msg": tr("auth.too_many_attempts")}), 429
        return jsonify({"msg": tr("auth.code_wrong")}), 400

    ud = record["data"]
    try:
        now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        assigned_role = "user"

        db.q(
            """INSERT INTO users(username,password,first_name,last_name,birthday,email,bio,skills,created_at,average_rating,role,auth_provider)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                ud["username"],
                ud["password"],
                ud["first_name"],
                ud["last_name"],
                ud["birthday"],
                ud["email"],
                "",
                "",
                now_time,
                0.0,
                assigned_role,
                "password",
            ),
        )

        del pending_verifications[email]
        return jsonify({"msg": "ok", "role": assigned_role})
    except Exception:
        return jsonify({"msg": tr("auth.register.failed")}), 400


@app.route("/forgot-password/send-code", methods=["POST"])
def forgot_password_send_code():
    d = request.json or {}
    email = str(d.get("email", "")).strip().lower()

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
        return jsonify({"msg": tr("auth.email_invalid")}), 400

    # Har doim bir xil javob qaytaramiz: email accountga tegishli ekanini oshkor qilmaymiz.
    user = db.q("SELECT id FROM users WHERE lower(email)=?", (email,)).fetchone()
    if not user:
        return jsonify({"msg": tr("auth.reset.code_sent")})

    code = str(secrets.randbelow(900000) + 100000)
    now_dt = datetime.datetime.now()
    expired_keys = [key for key, value in pending_password_resets.items() if now_dt > value.get("expiry", now_dt)]
    for key in expired_keys:
        pending_password_resets.pop(key, None)

    pending_password_resets[email] = {
        "code": code,
        "attempts": 0,
        "user_id": int(user[0]),
        "expiry": now_dt + datetime.timedelta(minutes=10),
    }

    if not send_auth_code_email(email, code, "reset"):
        pending_password_resets.pop(email, None)
        return jsonify({"msg": tr("auth.reset.email_failed")}), 502

    return jsonify({"msg": tr("auth.reset.code_sent")})


@app.route("/forgot-password/reset", methods=["POST"])
def forgot_password_reset():
    d = request.json or {}
    email = str(d.get("email", "")).strip().lower()
    code = str(d.get("code", "")).strip()
    new_password = str(d.get("password", ""))

    if not email or not code or len(code) != 6 or not code.isdigit():
        return jsonify({"msg": tr("auth.reset.bad_input")}), 400
    if len(new_password) < 8 or len(new_password) > 256:
        return jsonify({"msg": tr("auth.reset.password_length")}), 400

    record = pending_password_resets.get(email)
    if not record:
        return jsonify({"msg": tr("auth.reset.no_code")}), 400

    if datetime.datetime.now() > record["expiry"]:
        pending_password_resets.pop(email, None)
        return jsonify({"msg": tr("auth.code_expired")}), 400

    record["attempts"] += 1
    if not secrets.compare_digest(record["code"], code):
        if record["attempts"] >= 5:
            pending_password_resets.pop(email, None)
            return jsonify({"msg": tr("auth.too_many_attempts")}), 429
        return jsonify({"msg": tr("auth.code_wrong")}), 400

    password_hash = generate_password_hash(new_password)
    db.q(
        "UPDATE users SET password=?, token_version=COALESCE(token_version,0)+1 WHERE id=?",
        (password_hash, record["user_id"]),
    ).close()
    pending_password_resets.pop(email, None)
    return jsonify({"msg": "ok"})


@app.route("/logout", methods=["POST"])
@auth
def logout():
    db.q("UPDATE users SET token_version=COALESCE(token_version,0)+1 WHERE id=?", (request.uid,)).close()
    return jsonify({"msg": "ok"})
