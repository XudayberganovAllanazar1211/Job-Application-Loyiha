"""Favorites, portfolio, ratings, leaderboard, avatars and profiles."""

import datetime
import os
import re
import sqlite3
import uuid
from PIL import Image, ImageOps, UnidentifiedImageError
from flask import jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from database import db
from core import (
    PORTFOLIO_UPLOAD_DIR,
    PROFILE_UPLOAD_DIR,
    _active_block_row,
    _block_payload,
    app,
    auth,
    enforce_block,
)

# -------- FAVORITES / PORTFOLIO / CHAT 2.0 --------
@app.route("/favorites", methods=["GET", "POST", "DELETE"])
@auth
def favorites():
    allowed_types = {"job", "user", "service"}

    if request.method == "GET":
        target_type = str(request.args.get("target_type", "")).strip().lower()
        if target_type and target_type not in allowed_types:
            return jsonify({"msg": "Sevimli obyekt turi noto‘g‘ri"}), 400
        sql = "SELECT target_type,target_id,created_at FROM favorites WHERE user_id=?"
        args = [request.uid]
        if target_type:
            sql += " AND target_type=?"
            args.append(target_type)
        sql += " ORDER BY id DESC LIMIT 500"
        items = db.q(sql, tuple(args)).fetchall()
        return jsonify([
            {"target_type": x[0], "target_id": x[1], "created_at": x[2]}
            for x in items
        ])

    data = request.json or {}
    target_type = str(data.get("target_type", "")).strip().lower()
    try:
        target_id = int(data.get("target_id"))
    except (TypeError, ValueError):
        return jsonify({"msg": "Obyekt ID raqami noto‘g‘ri"}), 400

    if target_type not in allowed_types or target_id <= 0:
        return jsonify({"msg": "Sevimli obyekt ma’lumoti noto‘g‘ri"}), 400

    if target_type == "job":
        target = db.q("SELECT id FROM jobs WHERE id=?", (target_id,)).fetchone()
    elif target_type == "user":
        target = db.q("SELECT id FROM users WHERE id=?", (target_id,)).fetchone()
    else:
        target = db.q("SELECT id FROM services WHERE id=?", (target_id,)).fetchone()
    if not target:
        return jsonify({"msg": "Saqlanadigan obyekt topilmadi"}), 404

    if request.method == "POST":
        db.q(
            "INSERT OR IGNORE INTO favorites(user_id,target_type,target_id,created_at) VALUES(?,?,?,?)",
            (request.uid,target_type,target_id,datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        ).close()
        return jsonify({"msg": "ok", "favorited": True})

    db.q(
        "DELETE FROM favorites WHERE user_id=? AND target_type=? AND target_id=?",
        (request.uid,target_type,target_id),
    ).close()
    return jsonify({"msg": "ok", "favorited": False})


@app.route("/portfolio", methods=["GET", "POST"])
@auth
def portfolio():
    if request.method == "GET":
        username = str(request.args.get("username", "")).strip()
        owner_id = request.uid
        if username:
            owner = db.q("SELECT id FROM users WHERE username=?", (username,)).fetchone()
            if not owner:
                return jsonify({"msg": "Foydalanuvchi topilmadi"}), 404
            owner_id = owner[0]
        items = db.q(
            """SELECT id,title,description,url,image_url,file_url,file_name,created_at,updated_at
               FROM portfolio_items WHERE user_id=? ORDER BY id DESC LIMIT 50""",
            (owner_id,),
        ).fetchall()
        return jsonify([
            {"id": x[0],"title": x[1],"description": x[2],"url": x[3],"image_url": x[4],
             "file_url": x[5],"file_name": x[6],"created_at": x[7],"updated_at": x[8]}
            for x in items
        ])

    data = request.json or {}
    title = str(data.get("title", "")).strip()
    description = str(data.get("description", "")).strip()
    url = str(data.get("url", "")).strip()
    image_url = str(data.get("image_url", "")).strip()
    if not title or len(title) > 120:
        return jsonify({"msg": "Portfolio nomi 1–120 belgidan iborat bo‘lishi kerak"}), 400
    if len(description) > 2000 or len(url) > 1000 or len(image_url) > 1000:
        return jsonify({"msg": "Portfolio maydonlaridan biri juda uzun"}), 400
    if url and not re.fullmatch(r"https?://\S+", url):
        return jsonify({"msg": "Portfolio havolasi noto‘g‘ri"}), 400
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    result = db.q(
        """INSERT INTO portfolio_items(user_id,title,description,url,image_url,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?)""",
        (request.uid,title,description,url,image_url,now,now),
    )
    item_id = result.lastrowid
    result.close()
    return jsonify({"msg": "Portfolio qo‘shildi.", "id": item_id}), 201
PORTFOLIO_ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "jpeg", "webp", "doc", "docx"}
PORTFOLIO_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
MAX_PORTFOLIO_FILE_SIZE = 10 * 1024 * 1024


@app.route("/portfolio/upload", methods=["POST"])
@auth
def upload_portfolio_file():
    count = db.q("SELECT COUNT(*) FROM portfolio_items WHERE user_id=?", (request.uid,)).fetchone()[0]
    if count >= 3:
        return jsonify({"ok": False, "msg": "Maksimal 3 ta portfolio qo‘shish mumkin."}), 400

    upload = request.files.get("file")
    raw_title = str(request.form.get("title", "")).strip()
    description = str(request.form.get("description", "")).strip()
    url = str(request.form.get("url", "")).strip()

    if not upload or not upload.filename:
        return jsonify({"ok": False, "msg": "Portfolio fayli tanlanmadi"}), 400

    original_filename = upload.filename.strip()
    fallback_title = os.path.splitext(secure_filename(original_filename))[0].strip()
    title = raw_title or fallback_title
    if not title or len(title) > 120:
        return jsonify({"ok": False, "msg": "Portfolio nomi 1–120 belgidan iborat bo‘lishi kerak"}), 400
    if len(description) > 2000 or len(url) > 1000:
        return jsonify({"ok": False, "msg": "Portfolio maydonlaridan biri juda uzun"}), 400
    if url and not re.fullmatch(r"https?://\S+", url):
        return jsonify({"msg": "Portfolio havolasi noto‘g‘ri"}), 400

    original_name = secure_filename(upload.filename)
    extension = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
    if extension not in PORTFOLIO_ALLOWED_EXTENSIONS:
        return jsonify({"msg": "Faqat PDF, PNG, JPG, JPEG yoki WEBP fayl yuklash mumkin"}), 400

    upload.seek(0, os.SEEK_END)
    size = upload.tell()
    upload.seek(0)
    if size > MAX_PORTFOLIO_FILE_SIZE:
        return jsonify({"msg": "Portfolio fayli 10 MB dan oshmasligi kerak"}), 400

    try:
        stored_extension = extension
        if extension in PORTFOLIO_IMAGE_EXTENSIONS:
            Image.MAX_IMAGE_PIXELS = 20_000_000
            source = Image.open(upload.stream)
            source.verify()
            upload.stream.seek(0)
            image = Image.open(upload.stream)
            image = ImageOps.exif_transpose(image)
            if image.width * image.height > 20_000_000:
                return jsonify({"msg": "Rasm o‘lchami juda katta"}), 400
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            stored_extension = "webp"
            stored_name = f"{uuid.uuid4().hex}.{stored_extension}"
            filepath = os.path.join(PORTFOLIO_UPLOAD_DIR, stored_name)
            image.save(filepath, "WEBP", quality=86, method=6)
            image.close()
            source.close()
        else:
            header = upload.stream.read(8)
            upload.stream.seek(0)
            valid_pdf = extension == "pdf" and header.startswith(b"%PDF-")
            valid_doc = extension == "doc" and header.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
            valid_docx = extension == "docx" and header.startswith(b"PK\x03\x04")
            if not (valid_pdf or valid_doc or valid_docx):
                return jsonify({"msg": "Yuklangan fayl formati yoki tarkibi noto‘g‘ri"}), 400
            stored_name = f"{uuid.uuid4().hex}.{stored_extension}"
            filepath = os.path.join(PORTFOLIO_UPLOAD_DIR, stored_name)
            upload.save(filepath)
    except (UnidentifiedImageError, OSError, ValueError):
        return jsonify({"msg": "Yuklangan faylni tekshirishda xatolik yuz berdi"}), 400

    file_url = f"/uploads/portfolio/{stored_name}"
    image_url = file_url if extension in PORTFOLIO_IMAGE_EXTENSIONS else ""
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        result = db.q(
            """INSERT INTO portfolio_items(
                   user_id,title,description,url,image_url,file_url,file_name,created_at,updated_at
               ) VALUES(?,?,?,?,?,?,?,?,?)""",
            (request.uid,title,description,url,image_url,file_url,original_name or stored_name,now,now),
        )
        item_id = result.lastrowid
        result.close()
    except Exception:
        if os.path.isfile(filepath):
            try:
                os.remove(filepath)
            except OSError:
                pass
        return jsonify({"ok": False, "msg": "Portfolio ma'lumotini saqlashda xatolik yuz berdi"}), 500

    return jsonify({
        "ok": True,
        "msg": "Portfolio qo‘shildi.",
        "id": item_id,
        "file_url": file_url,
        "file_name": original_name or stored_name,
        "image_url": image_url,
    }), 201


@app.route("/uploads/portfolio/<path:filename>")
def portfolio_upload(filename):
    return send_from_directory(PORTFOLIO_UPLOAD_DIR, filename)


@app.route("/portfolio/<int:item_id>", methods=["PATCH", "DELETE"])
@auth
def update_portfolio(item_id):
    item = db.q("SELECT user_id FROM portfolio_items WHERE id=?", (item_id,)).fetchone()
    if not item:
        return jsonify({"msg": "Portfolio topilmadi"}), 404
    if item[0] != request.uid:
        return jsonify({"msg": "Ruxsat berilmadi"}), 403

    if request.method == "DELETE":
        item = db.q("SELECT file_url FROM portfolio_items WHERE id=?", (item_id,)).fetchone()
        db.q("DELETE FROM portfolio_items WHERE id=?", (item_id,)).close()

        if item and item[0] and item[0].startswith("/uploads/portfolio/"):
            filename = item[0].rsplit("/", 1)[-1]
            filepath = os.path.join(PORTFOLIO_UPLOAD_DIR, filename)
            if os.path.isfile(filepath):
                try:
                    os.remove(filepath)
                except OSError:
                    pass
        return jsonify({"msg": "Portfolio o‘chirildi."})

    data = request.json or {}
    title = str(data.get("title", "")).strip()
    description = str(data.get("description", "")).strip()
    url = str(data.get("url", "")).strip()
    image_url = str(data.get("image_url", "")).strip()
    if not title or len(title) > 120 or len(description) > 2000 or len(url) > 1000 or len(image_url) > 1000:
        return jsonify({"msg": "Portfolio ma’lumotlari noto‘g‘ri"}), 400
    if url and not re.fullmatch(r"https?://\S+", url):
        return jsonify({"msg": "Portfolio havolasi noto‘g‘ri"}), 400
    db.q(
        "UPDATE portfolio_items SET title=?,description=?,url=?,image_url=?,updated_at=? WHERE id=?",
        (title,description,url,image_url,datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),item_id),
    ).close()
    return jsonify({"msg": "Portfolio yangilandi."})


# -------- RATINGS --------
@app.route("/rating", methods=["POST"])
@auth
def add_rating():
    block_response=enforce_block("rating")
    if block_response: return block_response

    
    d = request.json or {}
    job_id = d.get("job_id")
    to_user = d.get("to_user")
    score = d.get("score")
    comment = str(d.get("comment", "")).strip()

    if not job_id or to_user is None or score is None:
        return jsonify({"msg": "Ish identifikatori, baho beriladigan foydalanuvchi va ball kiritilishi shart"}), 400

    try:
        score = int(score)
        to_user = int(to_user)
        job_id = int(job_id)
    except (ValueError, TypeError):
        return jsonify({"msg": "Noto'g'ri ma'lumot formati"}), 400

    if score < 1 or score > 10:
        return jsonify({"msg": "Baho 1 dan 10 gacha bo'lishi kerak"}), 400
    if len(comment) > 2000:
        return jsonify({"msg": "Izoh 2000 belgidan oshmasligi kerak"}), 400

    if request.uid == to_user:
        return jsonify({"msg": "O'zingizga baho bera olmaysiz!"}), 400

    job = db.q("SELECT user_id, worker_id, status FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": "Ish topilmadi"}), 404

    if job[1] is None:
        return jsonify({"msg": "Bu ishda hali bajaruvchi yo'q"}), 400

    if job[2] != "finished":
        return jsonify({"msg": "Ish tugamaguncha baho berib bo'lmaydi"}), 400
    if request.uid != job[0] and request.uid != job[1]:
        return jsonify({"msg": "Siz ushbu ish ishtirokchisi emassiz"}), 403

    other_user = job[1] if request.uid == job[0] else job[0]
    if to_user != other_user:
        return jsonify({"msg": "Faqat ushbu ishdagi boshqa ishtirokchini baholashingiz mumkin"}), 400
    if db.q("SELECT id FROM ratings WHERE job_id=? AND from_user=?", (job_id, request.uid)).fetchone():
        return jsonify({"msg": "Bu ish uchun siz allaqachon baho bergansiz"}), 409

    now_time = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        result = db.q(
            "INSERT INTO ratings(job_id, from_user, to_user, score, comment, created_at) VALUES(?,?,?,?,?,?)",
            (job_id, request.uid, to_user, score, comment, now_time),
        )
        result.close()
    except sqlite3.IntegrityError:
        return jsonify({"msg": "Bu ish uchun siz allaqachon baho bergansiz"}), 409

    avg_row = db.q("SELECT AVG(score) FROM ratings WHERE to_user=?", (to_user,)).fetchone()
    avg_score = round(avg_row[0], 1) if avg_row and avg_row[0] is not None else 0.0
    result = db.q("UPDATE users SET average_rating=? WHERE id=?", (avg_score, to_user))
    result.close()

    return jsonify({"msg": "ok", "average_rating": avg_score})


# -------- LEADERBOARD --------
@app.route("/leaderboard")
@auth
def get_leaderboard():
    creators_raw = db.q(
        """SELECT u.id, u.first_name, u.last_name, u.username, COUNT(j.id) as count 
           FROM jobs j 
           JOIN users u ON j.user_id = u.id 
           WHERE j.status = 'finished' 
           GROUP BY u.id 
           ORDER BY count DESC 
           LIMIT 10"""
    ).fetchall()
    creators = [
        {"id": i[0], "name": f"{i[1]} {i[2]}".strip() if (i[1] or i[2]) else i[3], "username": i[3], "count": i[4]}
        for i in creators_raw
    ]

    workers_raw = db.q(
        """SELECT u.id, u.first_name, u.last_name, u.username, COUNT(j.id) as count 
           FROM jobs j 
           JOIN users u ON j.worker_id = u.id 
           WHERE j.status = 'finished' 
           GROUP BY u.id 
           ORDER BY count DESC 
           LIMIT 10"""
    ).fetchall()
    workers = [
        {"id": i[0], "name": f"{i[1]} {i[2]}".strip() if (i[1] or i[2]) else i[3], "username": i[3], "count": i[4]}
        for i in workers_raw
    ]

    return jsonify({"creators": creators, "workers": workers})
ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024


@app.route("/profile/avatar", methods=["POST"])
@auth
def upload_profile_avatar():
    image = request.files.get("image")
    if not image or not image.filename:
        return jsonify({"msg": "Rasm tanlanmadi"}), 400

    extension = image.filename.rsplit(".", 1)[-1].lower() if "." in image.filename else ""
    if extension not in ALLOWED_IMAGE_EXTENSIONS:
        return jsonify({"msg": "Faqat PNG, JPG, JPEG yoki WEBP rasm yuklash mumkin"}), 400

    image.seek(0, os.SEEK_END)
    size = image.tell()
    image.seek(0)
    if size > MAX_PROFILE_IMAGE_SIZE:
        return jsonify({"msg": "Rasm hajmi 5 MB dan oshmasligi kerak"}), 400

    try:
        Image.MAX_IMAGE_PIXELS = 20_000_000
        source = Image.open(image.stream)
        source.verify()
        image.stream.seek(0)
        avatar = Image.open(image.stream)
        avatar = ImageOps.exif_transpose(avatar)
        if avatar.width * avatar.height > 20_000_000:
            return jsonify({"msg": "Rasm o‘lchami juda katta"}), 400
        if avatar.mode not in ("RGB", "RGBA"):
            avatar = avatar.convert("RGBA" if "A" in avatar.getbands() else "RGB")
        filename = f"{request.uid}_{uuid.uuid4().hex}.webp"
        filepath = os.path.join(PROFILE_UPLOAD_DIR, filename)
        avatar.save(filepath, "WEBP", quality=85, method=6)
        avatar.close()
        source.close()
    except (UnidentifiedImageError, OSError, ValueError):
        return jsonify({"msg": "Yuklangan fayl haqiqiy rasm emas"}), 400

    avatar_url = f"/uploads/profile_pictures/{filename}"
    old_avatar = db.q("SELECT avatar_url FROM users WHERE id=?", (request.uid,)).fetchone()
    old_url = old_avatar[0] if old_avatar else ""
    result = db.q("UPDATE users SET avatar_url=? WHERE id=?", (avatar_url, request.uid))
    result.close()

    if old_url and old_url.startswith("/uploads/profile_pictures/"):
        old_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), old_url.lstrip("/").replace("/", os.sep))
        if os.path.isfile(old_path) and old_path != filepath:
            try:
                os.remove(old_path)
            except OSError:
                pass

    return jsonify({"msg": "ok", "avatar_url": avatar_url})


@app.route("/uploads/profile_pictures/<path:filename>")
def profile_avatar(filename):
    return send_from_directory(PROFILE_UPLOAD_DIR, filename)


# -------- PUBLIC PROFILES --------
@app.route("/profiles/<string:username>", methods=["GET"])
@auth
def public_profile(username):
    username = username.strip()
    if not username:
        return jsonify({"msg": "Foydalanuvchi nomi kiritilmagan"}), 400

    u = db.q(
        """SELECT id, username, first_name, last_name, email, birthday, bio, skills, created_at,
                  average_rating, role, avatar_url
           FROM users
           WHERE username=?""",
        (username,),
    ).fetchone()
    if not u:
        return jsonify({"msg": "Foydalanuvchi topilmadi"}), 404

    created_jobs_count = db.q("SELECT COUNT(*) FROM jobs WHERE user_id=?", (u[0],)).fetchone()[0]
    completed_jobs_count = db.q(
        "SELECT COUNT(*) FROM jobs WHERE worker_id=? AND status='finished'", (u[0],)
    ).fetchone()[0]
    rating_res = db.q("SELECT AVG(score) FROM ratings WHERE to_user=?", (u[0],)).fetchone()[0]
    avg_rating = round(float(rating_res), 1) if rating_res is not None else 0.0
    reviews_count = db.q("SELECT COUNT(*) FROM ratings WHERE to_user=?", (u[0],)).fetchone()[0]
    worker_jobs = db.q("SELECT COUNT(*) FROM jobs WHERE worker_id=?", (u[0],)).fetchone()[0]
    successful_worker_jobs = db.q("SELECT COUNT(*) FROM jobs WHERE worker_id=? AND status='finished'", (u[0],)).fetchone()[0]
    success_rate = round((successful_worker_jobs / worker_jobs) * 100, 1) if worker_jobs else 0.0
    portfolio_rows = db.q(
        """SELECT id,title,description,url,image_url,file_url,file_name,created_at,updated_at
           FROM portfolio_items WHERE user_id=? ORDER BY id DESC LIMIT 50""",
        (u[0],),
    ).fetchall()

    visible_email = u[4] or "" if (u[0] == request.uid or getattr(request, "user_role", "user") == "admin") else ""

    return jsonify({
        "id": u[0],
        "username": u[1],
        "first_name": u[2] or "",
        "last_name": u[3] or "",
        "email": visible_email,
        "bio": u[6] or "",
        "skills": u[7] or "",
        "created_at": u[8] or "",
        "average_rating": avg_rating,
        "avg_rating": avg_rating,
        "role": u[10] or "user",
        "avatar_url": u[11] or "",
        "created_jobs_count": created_jobs_count,
        "completed_jobs_count": completed_jobs_count,
        "reviews_count": reviews_count,
        "success_rate": success_rate,
        "portfolio": [
            {"id": x[0], "title": x[1], "description": x[2], "url": x[3], "image_url": x[4],
             "file_url": x[5], "file_name": x[6], "created_at": x[7], "updated_at": x[8]}
            for x in portfolio_rows
        ],
    })


# -------- PROFILE --------
@app.route("/profile", methods=["GET", "PUT"])
@auth
def profile():
    if request.method == "GET":
        u = db.q(
            "SELECT id, username, first_name, last_name, email, birthday, bio, skills, created_at, average_rating, role, avatar_url, COALESCE(balance, 0) FROM users WHERE id=?",
            (request.uid,),
        ).fetchone()
        if not u:
            return jsonify({"msg": "Foydalanuvchi topilmadi"}), 404

        created_jobs_count = db.q("SELECT COUNT(*) FROM jobs WHERE user_id=?", (request.uid,)).fetchone()[0]
        completed_jobs_count = db.q(
            "SELECT COUNT(*) FROM jobs WHERE worker_id=? AND status='finished'", (request.uid,)
        ).fetchone()[0]

        rating_res = db.q("SELECT AVG(score) FROM ratings WHERE to_user=?", (request.uid,)).fetchone()[0]
        avg_rating = round(rating_res, 1) if rating_res is not None else 0.0
        user_role = u[10] if len(u) > 10 and u[10] else "user"
        avatar_url = u[11] if len(u) > 11 and u[11] else ""
        balance = float(u[12] or 0)
        portfolio_rows = db.q(
            """SELECT id,title,description,url,image_url,file_url,file_name,created_at,updated_at
               FROM portfolio_items WHERE user_id=? ORDER BY id DESC LIMIT 50""",
            (request.uid,),
        ).fetchall()

        return jsonify({
            "id": u[0],
            "username": u[1],
            "first_name": u[2] or "",
            "last_name": u[3] or "",
            "email": u[4] or "",
            "birthday": u[5] or "",
            "bio": u[6] or "",
            "skills": u[7] or "",
            "created_at": u[8] or "",
            "average_rating": avg_rating,
            "role": user_role,
            "created_jobs_count": created_jobs_count,
            "completed_jobs_count": completed_jobs_count,
            "avg_rating": avg_rating,
            "avatar_url": avatar_url,
            "balance": balance,
            "active_blocks": [_block_payload(x) for x in _active_block_row(request.uid)],
            "portfolio": [
                {"id": x[0], "title": x[1], "description": x[2], "url": x[3], "image_url": x[4],
                 "file_url": x[5], "file_name": x[6], "created_at": x[7], "updated_at": x[8]}
                for x in portfolio_rows
            ],
        })

    elif request.method == "PUT":
        d = request.json or {}
        username = str(d.get("username", "")).strip()
        email = str(d.get("email", "")).strip().lower()

        if not username or not email:
            return jsonify({"msg": "Foydalanuvchi nomi va elektron pochta kiritilishi shart"}), 400
        if not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", username):
            return jsonify({"msg": "Foydalanuvchi nomi 3–32 belgidan iborat bo‘lishi kerak"}), 400
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
            return jsonify({"msg": "Elektron pochta manzili noto‘g‘ri"}), 400

        first_name = str(d.get("first_name", "")).strip()
        last_name = str(d.get("last_name", "")).strip()
        birthday = str(d.get("birthday", "")).strip()
        bio = str(d.get("bio", "")).strip()
        skills = str(d.get("skills", "")).strip()
        if len(first_name) > 100 or len(last_name) > 100 or len(birthday) > 32 or len(bio) > 2000 or len(skills) > 2000:
            return jsonify({"msg": "Profil maydonlaridan biri juda uzun"}), 400

        exists_u = db.q("SELECT id FROM users WHERE username=? AND id!=?", (username, request.uid)).fetchone()
        if exists_u:
            return jsonify({"msg": "Ushbu foydalanuvchi nomi allaqachon band!"}), 400

        exists_e = db.q("SELECT id FROM users WHERE email=? AND id!=?", (email, request.uid)).fetchone()
        if exists_e:
            return jsonify({"msg": "Ushbu elektron pochta allaqachon ro‘yxatdan o‘tgan!"}), 400

        try:
            result = db.q(
                """UPDATE users
                   SET first_name=?, last_name=?, birthday=?, username=?, email=?, bio=?, skills=?
                   WHERE id=?""",
                (
                    first_name,
                    last_name,
                    birthday,
                    username,
                    email,
                    bio,
                    skills,
                    request.uid,
                ),
            )
            result.close()
        except sqlite3.IntegrityError:
            return jsonify({"msg": "Foydalanuvchi nomi yoki elektron pochta boshqa hisobda band"}), 409

        return jsonify({"msg": "ok"})
