"""Messages, attachments, conversations, presence and typing."""

import datetime
import os
import time
import uuid
from flask import jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from database import db
from core import CHAT_UPLOAD_DIR, admin_required, app, auth, enforce_block

CHAT_ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "jpeg", "webp", "gif", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "zip"}
CHAT_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
MAX_CHAT_FILE_SIZE = 10 * 1024 * 1024


def _chat_file_type(stream):
    header = stream.read(16)
    stream.seek(0)
    if header.startswith(b"%PDF-"):
        return "pdf"
    if header.startswith(bytes.fromhex("504B0304")):
        return "zip"
    if header.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
        return "ole"
    if header.startswith(bytes.fromhex("89504E470D0A1A0A")):
        return "png"
    if header.startswith(bytes.fromhex("FFD8FF")):
        return "jpeg"
    if header.startswith(b"GIF87a") or header.startswith(b"GIF89a"):
        return "gif"
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return "webp"
    return ""


def _chat_participant(job_id, user_id):
    return db.q(
        """SELECT user_id, worker_id
           FROM jobs
           WHERE id=?
             AND worker_id IS NOT NULL
             AND status NOT IN ('active', 'blocked')
             AND (user_id=? OR worker_id=?)""",
        (job_id, user_id, user_id),
    ).fetchone()


@app.route("/message", methods=["POST"])
@auth
def send_message():
    block_response=enforce_block("chat")
    if block_response: return block_response

    
    if request.content_type and request.content_type.startswith("multipart/form-data"):
        message_text = str(request.form.get("message", "")).strip()
        job_id_raw = request.form.get("job_id")
        receiver_id_raw = request.form.get("receiver_id")
        attachment = request.files.get("file")
    else:
        data = request.json or {}
        message_text = str(data.get("message", "")).strip()
        job_id_raw = data.get("job_id")
        receiver_id_raw = data.get("receiver_id")
        attachment = None

    try:
        job_id = int(job_id_raw)
    except (TypeError, ValueError):
        return jsonify({"msg": "Xabar ma'lumotlari noto'g'ri"}), 400

    job = _chat_participant(job_id, request.uid)
    if not job:
        return jsonify({"msg": "Bu chatga kirish huquqingiz yo'q"}), 403

    owner_id, worker_id = job
    if not worker_id:
        return jsonify({"msg": "Bu ishni hali hech kim qabul qilmagan"}), 400
    if receiver_id_raw in (None, ""):
        receiver_id = worker_id if request.uid == owner_id else owner_id
    else:
        try:
            receiver_id = int(receiver_id_raw)
        except (TypeError, ValueError):
            return jsonify({"msg": "Xabar ma'lumotlari noto'g'ri"}), 400
    if receiver_id not in (owner_id, worker_id) or receiver_id == request.uid:
        return jsonify({"msg": "Qabul qiluvchi ushbu chat ishtirokchisi emas"}), 403

    if not message_text and not attachment:
        return jsonify({"msg": "Xabar yoki fayl yuboring"}), 400
    if len(message_text) > 5000:
        return jsonify({"msg": "Xabar 5000 belgidan oshmasligi kerak"}), 400

    attachment_url = ""
    attachment_name = ""
    attachment_type = ""

    if attachment and attachment.filename:
        original_name = secure_filename(attachment.filename)
        if not original_name:
            return jsonify({"msg": "Fayl nomi noto'g'ri"}), 400
        extension = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
        if extension not in CHAT_ALLOWED_EXTENSIONS:
            return jsonify({"msg": "Bu fayl turi qo'llab-quvvatlanmaydi"}), 400

        attachment.seek(0, os.SEEK_END)
        size = attachment.tell()
        attachment.seek(0)
        if size > MAX_CHAT_FILE_SIZE:
            return jsonify({"msg": "Fayl hajmi 10 MB dan oshmasligi kerak"}), 400

        detected = _chat_file_type(attachment.stream)
        valid_image = extension in CHAT_IMAGE_EXTENSIONS and detected == ("jpeg" if extension in {"jpg", "jpeg"} else extension)
        valid_document = extension == "pdf" and detected == "pdf"
        valid_office = extension in {"doc", "xls", "ppt"} and detected == "ole"
        valid_office_zip = extension in {"docx", "xlsx", "pptx", "zip"} and detected == "zip"
        valid_text = extension == "txt"
        if not (valid_image or valid_document or valid_office or valid_office_zip or valid_text):
            return jsonify({"msg": "Fayl mazmuni uning kengaytmasiga mos kelmadi"}), 400

        stored_name = f"{uuid.uuid4().hex}.{extension}"
        filepath = os.path.join(CHAT_UPLOAD_DIR, stored_name)
        attachment.save(filepath)
        attachment_url = f"/uploads/chat/{stored_name}"
        attachment_name = original_name
        attachment_type = "image" if extension in CHAT_IMAGE_EXTENSIONS else extension

    now_time = datetime.datetime.now(datetime.timezone.utc).isoformat()
    result = db.q(
        """INSERT INTO messages(sender_id,receiver_id,job_id,message,sent_at,read_at,attachment_url,attachment_name,attachment_type)
           VALUES(?,?,?,?,?,?,?,?,?)""",
        (request.uid, receiver_id, job_id, message_text, now_time, None, attachment_url, attachment_name, attachment_type),
    )
    result.close()
    return jsonify({"msg": "sent", "ok": True})


@app.route("/messages/<int:job_id>")
@auth
def get_messages(job_id):
    block_response=enforce_block("chat")
    if block_response: return block_response

    
    job = _chat_participant(job_id, request.uid)
    if not job:
        return jsonify({"msg": "Bu chatga kirish huquqingiz yo'q"}), 403

    db.q(
        "UPDATE messages SET read_at=? WHERE job_id=? AND receiver_id=? AND read_at IS NULL",
        (datetime.datetime.now(datetime.timezone.utc).isoformat(), job_id, request.uid),
    ).close()

    items = db.q(
        """SELECT m.id,m.sender_id,m.receiver_id,m.job_id,m.message,m.sent_at,m.read_at,
                  m.attachment_url,m.attachment_name,m.attachment_type,
                  CASE WHEN m.sender_id=u.id THEN TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')) ELSE '' END AS sender_name,
                  COALESCE(u.avatar_url,'') AS sender_avatar_url
           FROM messages m
           LEFT JOIN users u ON u.id=m.sender_id
           WHERE m.job_id=? ORDER BY m.id ASC LIMIT 500""",
        (job_id,),
    ).fetchall()

    return jsonify([
        {
            "id": x[0], "sender_id": x[1], "receiver_id": x[2], "job_id": x[3],
            "message": x[4] or "", "sent_at": x[5] or "", "read_at": x[6],
            "attachment_url": x[7] or "", "attachment_name": x[8] or "", "attachment_type": x[9] or "",
            "sender_name": x[10] or "", "sender_avatar_url": x[11] or ""
        }
        for x in items
    ])


@app.route("/admin/report/<int:report_id>/attachment")
@admin_required
def admin_report_attachment(report_id):
    row = db.q(
        """SELECT m.attachment_url
           FROM reports r
           JOIN messages m ON m.id=r.message_id
           WHERE r.id=?
           LIMIT 1""",
        (report_id,),
    ).fetchone()
    if not row or not row[0]:
        return jsonify({"msg": "Bu shikoyatga biriktirilgan fayl topilmadi"}),404
    attachment_url = row[0]
    prefix = "/uploads/chat/"
    if not attachment_url.startswith(prefix):
        return jsonify({"msg": "Biriktirilgan fayl manzili noto'g'ri"}),400
    filename = attachment_url[len(prefix):]
    if not filename or "/" in filename or "\\" in filename:
        return jsonify({"msg": "Biriktirilgan fayl nomi noto'g'ri"}),400
    filepath = os.path.join(CHAT_UPLOAD_DIR, filename)
    if not os.path.isfile(filepath):
        return jsonify({"msg": "Biriktirilgan fayl serverda topilmadi"}),404
    return send_from_directory(CHAT_UPLOAD_DIR, filename, as_attachment=False)

@app.route("/uploads/chat/<path:filename>")
@auth
def chat_upload(filename):
    row = db.q(
        """SELECT 1 FROM messages m
           JOIN jobs j ON j.id=m.job_id
           WHERE m.attachment_url=? AND (j.user_id=? OR j.worker_id=?)
           LIMIT 1""",
        (f"/uploads/chat/{filename}", request.uid, request.uid),
    ).fetchone()
    if not row:
        return jsonify({"msg": "Fayl topilmadi yoki ruxsat berilmadi"}), 404
    return send_from_directory(CHAT_UPLOAD_DIR, filename, as_attachment=False)


@app.route("/messages/unread-count")
@auth
def unread_message_count():
    count = db.q(
        "SELECT COUNT(*) FROM messages WHERE receiver_id=? AND read_at IS NULL",
        (request.uid,),
    ).fetchone()[0]
    return jsonify({"unread": int(count)})


@app.route("/conversations")
@auth
def conversations():
    block_response=enforce_block("chat")
    if block_response: return block_response

    
    items = db.q(
        """SELECT m.id,m.job_id,m.sender_id,m.receiver_id,m.message,m.sent_at,m.read_at,j.title,
                  CASE WHEN m.sender_id=? THEN r.username ELSE s.username END as other_username
           FROM messages m
           JOIN jobs j ON j.id=m.job_id
           LEFT JOIN users s ON s.id=m.sender_id
           LEFT JOIN users r ON r.id=m.receiver_id
           WHERE j.worker_id IS NOT NULL
             AND j.status NOT IN ('active', 'blocked')
             AND m.id IN (
               SELECT MAX(m2.id) FROM messages m2
               WHERE m2.sender_id=? OR m2.receiver_id=?
               GROUP BY m2.job_id
           )
           ORDER BY m.id DESC LIMIT 100""",
        (request.uid,request.uid,request.uid),
    ).fetchall()
    result=[]
    for x in items:
        unread = db.q(
            "SELECT COUNT(*) FROM messages WHERE job_id=? AND receiver_id=? AND read_at IS NULL",
            (x[1],request.uid),
        ).fetchone()[0]
        result.append({
            "job_id":x[1],"sender_id":x[2],"receiver_id":x[3],"message":x[4],
            "sent_at":x[5],"read_at":x[6],"title":x[7],"other_username":x[8] or "",
            "unread":int(unread)
        })
    return jsonify(result)


@app.route("/presence", methods=["POST"])
@auth
def update_presence():
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE users SET last_seen_at=? WHERE id=?", (now,request.uid)).close()
    return jsonify({"ok":True,"last_seen_at":now})


@app.route("/presence/<int:user_id>")
@auth
def get_presence(user_id):
    if user_id != request.uid:
        block_response = enforce_block("chat")
        if block_response:
            return block_response
        raw_job_id = request.args.get("job_id")
        try:
            presence_job_id = int(raw_job_id)
        except (TypeError, ValueError):
            return jsonify({"msg":"Presence ma’lumotini olish uchun chat identifikatori talab qilinadi"}),403

        chat_job = _chat_participant(presence_job_id, request.uid)
        if not chat_job or user_id not in chat_job:
            return jsonify({"msg":"Presence ma’lumotiga ruxsat berilmadi"}),403

    row = db.q("SELECT last_seen_at FROM users WHERE id=?", (user_id,)).fetchone()
    if not row:
        return jsonify({"msg":"Foydalanuvchi topilmadi"}),404
    online=False
    last_seen=row[0] or ""
    if last_seen:
        try:
            seen=datetime.datetime.fromisoformat(last_seen)
            online=(datetime.datetime.now(datetime.timezone.utc)-seen).total_seconds()<=75
        except ValueError:
            pass
    return jsonify({"online":online,"last_seen_at":last_seen})


@app.route("/typing/<int:job_id>", methods=["GET", "POST"])
@auth
def typing(job_id):
    block_response=enforce_block("chat")
    if block_response: return block_response

    
    job = _chat_participant(job_id, request.uid)
    if not job:
        return jsonify({"msg":"Bu chatga kirish huquqingiz yo‘q"}),403
    now=time.time()
    conn=db.get_connection()
    try:
        conn.execute("DELETE FROM typing_states WHERE updated_at < ?", (now-8,))
        if request.method=="POST":
            active=bool((request.json or {}).get("typing"))
            if active:
                conn.execute(
                    "INSERT INTO typing_states(job_id,user_id,updated_at) VALUES(?,?,?) ON CONFLICT(job_id,user_id) DO UPDATE SET updated_at=excluded.updated_at",
                    (job_id,request.uid,now),
                )
            else:
                conn.execute("DELETE FROM typing_states WHERE job_id=? AND user_id=?", (job_id,request.uid))
        row=conn.execute(
            "SELECT user_id,updated_at FROM typing_states WHERE job_id=? AND user_id!=?",
            (job_id,request.uid),
        ).fetchone()
        conn.commit()
    finally:
        conn.close()
    return jsonify({"typing":bool(row and now-row[1]<=4)})
