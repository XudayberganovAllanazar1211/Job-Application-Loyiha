"""Messages, attachments, conversations, presence and typing."""

import datetime
import os
import time
import uuid
from PIL import Image, ImageOps, UnidentifiedImageError
from flask import jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from database import db
from i18n import tr
from core import CHAT_UPLOAD_DIR, admin_required, app, auth, enforce_block

CHAT_ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "jpeg", "webp", "gif", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "zip"}
CHAT_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
MAX_CHAT_FILE_SIZE = 10 * 1024 * 1024
# Photos are re-encoded so EXIF data (GPS position, phone model, time) never reaches the other side.
CHAT_REENCODE_FORMATS = {"jpg": "JPEG", "jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}
# Pictures and PDFs may open in the browser; every other type is always downloaded.
CHAT_INLINE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif", "pdf"}


def _save_clean_chat_image(stream, filepath, extension):
    """Re-encode a chat photo without metadata. Returns False when it is not a readable image."""
    try:
        with Image.open(stream) as source:
            source.load()
            image = ImageOps.exif_transpose(source)
            target_format = CHAT_REENCODE_FORMATS[extension]
            if target_format == "JPEG" and image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            options = {"quality": 90} if target_format in ("JPEG", "WEBP") else {"optimize": True}
            image.save(filepath, format=target_format, **options)
        return True
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        try:
            os.remove(filepath)
        except OSError:
            pass
        return False


def _send_chat_file(filename):
    extension = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    response = send_from_directory(
        CHAT_UPLOAD_DIR, filename, as_attachment=extension not in CHAT_INLINE_EXTENSIONS
    )
    response.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
    response.headers["Cache-Control"] = "private, no-store"
    return response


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
        reply_to_raw = request.form.get("reply_to_id")
        attachment = request.files.get("file")
    else:
        data = request.json or {}
        message_text = str(data.get("message", "")).strip()
        job_id_raw = data.get("job_id")
        receiver_id_raw = data.get("receiver_id")
        reply_to_raw = data.get("reply_to_id")
        attachment = None

    try:
        job_id = int(job_id_raw)
    except (TypeError, ValueError):
        return jsonify({"msg": tr("chat.bad_data")}), 400

    job = _chat_participant(job_id, request.uid)
    if not job:
        return jsonify({"msg": tr("chat.no_access")}), 403

    owner_id, worker_id = job
    if not worker_id:
        return jsonify({"msg": tr("chat.no_worker")}), 400
    if receiver_id_raw in (None, ""):
        receiver_id = worker_id if request.uid == owner_id else owner_id
    else:
        try:
            receiver_id = int(receiver_id_raw)
        except (TypeError, ValueError):
            return jsonify({"msg": tr("chat.bad_data")}), 400
    if receiver_id not in (owner_id, worker_id) or receiver_id == request.uid:
        return jsonify({"msg": tr("chat.wrong_receiver")}), 403

    if not message_text and not attachment:
        return jsonify({"msg": tr("chat.empty")}), 400
    if len(message_text) > 5000:
        return jsonify({"msg": tr("chat.too_long")}), 400

    # A reply must point at a message in this same chat.
    reply_to_id = None
    if reply_to_raw not in (None, "", "null"):
        try:
            reply_to_id = int(reply_to_raw)
        except (TypeError, ValueError):
            return jsonify({"msg": tr("chat.reply.bad")}), 400
        if not db.q("SELECT 1 FROM messages WHERE id=? AND job_id=?", (reply_to_id, job_id)).fetchone():
            return jsonify({"msg": tr("chat.reply.not_found")}), 400

    attachment_url = ""
    attachment_name = ""
    attachment_type = ""

    if attachment and attachment.filename:
        original_name = secure_filename(attachment.filename)
        if not original_name:
            return jsonify({"msg": tr("chat.file.bad_name")}), 400
        extension = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
        if extension not in CHAT_ALLOWED_EXTENSIONS:
            return jsonify({"msg": tr("chat.file.bad_type")}), 400

        attachment.seek(0, os.SEEK_END)
        size = attachment.tell()
        attachment.seek(0)
        if size > MAX_CHAT_FILE_SIZE:
            return jsonify({"msg": tr("chat.file.too_big")}), 400

        detected = _chat_file_type(attachment.stream)
        valid_image = extension in CHAT_IMAGE_EXTENSIONS and detected == ("jpeg" if extension in {"jpg", "jpeg"} else extension)
        valid_document = extension == "pdf" and detected == "pdf"
        valid_office = extension in {"doc", "xls", "ppt"} and detected == "ole"
        valid_office_zip = extension in {"docx", "xlsx", "pptx", "zip"} and detected == "zip"
        valid_text = extension == "txt"
        if not (valid_image or valid_document or valid_office or valid_office_zip or valid_text):
            return jsonify({"msg": tr("chat.file.mismatch")}), 400

        stored_name = f"{uuid.uuid4().hex}.{extension}"
        filepath = os.path.join(CHAT_UPLOAD_DIR, stored_name)
        if extension in CHAT_REENCODE_FORMATS:
            if not _save_clean_chat_image(attachment.stream, filepath, extension):
                return jsonify({"msg": tr("chat.file.mismatch")}), 400
        else:
            attachment.save(filepath)
        attachment_url = f"/uploads/chat/{stored_name}"
        attachment_name = original_name
        attachment_type = "image" if extension in CHAT_IMAGE_EXTENSIONS else extension

    now_time = datetime.datetime.now(datetime.timezone.utc).isoformat()
    result = db.q(
        """INSERT INTO messages(sender_id,receiver_id,job_id,message,sent_at,read_at,attachment_url,attachment_name,attachment_type,reply_to_id)
           VALUES(?,?,?,?,?,?,?,?,?,?)""",
        (request.uid, receiver_id, job_id, message_text, now_time, None, attachment_url, attachment_name, attachment_type, reply_to_id),
    )
    message_id = result.lastrowid
    result.close()
    return jsonify({"msg": "sent", "ok": True, "id": message_id})


def _own_message(message_id):
    """The current user's own, not yet deleted message in a chat they can still access."""
    row = db.q(
        "SELECT id, job_id, sender_id, deleted_at, attachment_url FROM messages WHERE id=?",
        (message_id,),
    ).fetchone()
    if not row:
        return None, (jsonify({"msg": tr("chat.message.not_found")}), 404)
    if row[2] != request.uid or not _chat_participant(row[1], request.uid):
        return None, (jsonify({"msg": tr("chat.message.not_own")}), 403)
    if row[3]:
        return None, (jsonify({"msg": tr("chat.message.deleted")}), 400)
    return row, None


@app.route("/message/<int:message_id>", methods=["PATCH", "DELETE"])
@auth
def change_message(message_id):
    block_response = enforce_block("chat")
    if block_response:
        return block_response

    row, error = _own_message(message_id)
    if error:
        return error
    now_time = datetime.datetime.now(datetime.timezone.utc).isoformat()

    if request.method == "DELETE":
        # Soft delete: hidden from both participants, kept for reports and moderation.
        db.q("UPDATE messages SET deleted_at=? WHERE id=?", (now_time, message_id)).close()
        return jsonify({"msg": "deleted", "ok": True})

    message_text = str((request.json or {}).get("message", "")).strip()
    if not message_text and not row[4]:
        return jsonify({"msg": tr("chat.message.empty")}), 400
    if len(message_text) > 5000:
        return jsonify({"msg": tr("chat.too_long")}), 400
    db.q("UPDATE messages SET message=?, edited_at=? WHERE id=?", (message_text, now_time, message_id)).close()
    return jsonify({"msg": "edited", "ok": True, "edited_at": now_time})


@app.route("/messages/<int:job_id>")
@auth
def get_messages(job_id):
    block_response = enforce_block("chat")
    if block_response:
        return block_response

    job = _chat_participant(job_id, request.uid)
    if not job:
        return jsonify({"msg": tr("chat.no_access")}), 403

    incremental = any(
        key in request.args
        for key in ("after_id", "since", "limit", "before_id", "anchor", "mark_read")
    )
    mark_read = request.args.get("mark_read", "1") != "0"
    if mark_read:
        db.q(
            "UPDATE messages SET read_at=? WHERE job_id=? AND receiver_id=? AND read_at IS NULL",
            (datetime.datetime.now(datetime.timezone.utc).isoformat(), job_id, request.uid),
        ).close()

    def serialize(rows):
        result = []
        for x in rows:
            deleted = bool(x[13])
            reply = None
            if x[14] and not deleted:
                reply_deleted = bool(x[19])
                reply = {
                    "id": x[14],
                    "sender_id": x[15],
                    "message": "" if reply_deleted else (x[16] or "")[:200],
                    "attachment_name": "" if reply_deleted else (x[17] or ""),
                    "attachment_type": "" if reply_deleted else (x[18] or ""),
                    "deleted": reply_deleted,
                }
            result.append({
                "id": x[0], "sender_id": x[1], "receiver_id": x[2], "job_id": x[3],
                "message": "" if deleted else (x[4] or ""),
                "sent_at": x[5] or "", "read_at": x[6],
                "attachment_url": "" if deleted else (x[7] or ""),
                "attachment_name": "" if deleted else (x[8] or ""),
                "attachment_type": "" if deleted else (x[9] or ""),
                "sender_name": x[10] or "", "sender_avatar_url": x[11] or "",
                "edited_at": x[12] or "", "deleted": deleted,
                "reply_to": reply,
                "change_seq": int(x[20] or 0),
            })
        return result

    select_sql = """SELECT m.id,m.sender_id,m.receiver_id,m.job_id,m.message,m.sent_at,m.read_at,
                           m.attachment_url,m.attachment_name,m.attachment_type,
                           CASE WHEN m.sender_id=u.id THEN TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')) ELSE '' END AS sender_name,
                           COALESCE(u.avatar_url,'') AS sender_avatar_url,
                           m.edited_at, m.deleted_at,
                           p.id, p.sender_id, p.message, p.attachment_name, p.attachment_type, p.deleted_at,
                           COALESCE(m.change_seq,0)
                    FROM messages m
                    LEFT JOIN users u ON u.id=m.sender_id
                    LEFT JOIN messages p ON p.id=m.reply_to_id AND p.job_id=m.job_id
                    WHERE m.job_id=?"""

    if not incremental:
        rows = db.q(
            select_sql + " ORDER BY m.id DESC LIMIT 500",
            (job_id,),
        ).fetchall()
        return jsonify(serialize(list(reversed(rows))))

    try:
        limit = max(1, min(200, int(request.args.get("limit", "100"))))
        if "before_id" in request.args:
            before_id = int(request.args.get("before_id", "0"))
            if before_id <= 0:
                raise ValueError
            rows = db.q(
                select_sql + " AND m.id<? ORDER BY m.id DESC LIMIT ?",
                (job_id, before_id, limit + 1),
            ).fetchall()
            has_more = len(rows) > limit
            page = serialize(list(reversed(rows[:limit])))
            return jsonify({"messages": page, "has_more": has_more})

        after_id = int(request.args.get("after_id", "0"))
        since = int(request.args.get("since", "0"))
        if after_id < 0 or since < 0:
            raise ValueError
    except (TypeError, ValueError):
        return jsonify({"msg": tr("chat.bad_paging")}), 400

    # Capture the cursor before reading rows. A concurrent write after this point will
    # have a larger sequence and will safely be delivered by the next poll.
    cursor_row = db.q(
        "SELECT seq FROM chat_change_counters WHERE job_id=?",
        (job_id,),
    ).fetchone()
    snapshot_cursor = int(cursor_row[0]) if cursor_row else 0

    anchor = request.args.get("anchor", "")
    resync = False
    if after_id and anchor:
        anchor_row = db.q(
            "SELECT sent_at FROM messages WHERE id=? AND job_id=?",
            (after_id, job_id),
        ).fetchone()
        resync = not anchor_row or (anchor_row[0] or "") != anchor

    if resync or not request.args.get("after_id"):
        rows = db.q(
            select_sql + " ORDER BY m.id DESC LIMIT ?",
            (job_id, limit),
        ).fetchall()
        page_rows = list(reversed(rows))
        has_more = bool(db.q(
            "SELECT 1 FROM messages WHERE job_id=? ORDER BY id DESC LIMIT 1 OFFSET ?",
            (job_id, limit),
        ).fetchone())
        return jsonify({
            "messages": serialize(page_rows),
            "changed": [],
            "last_id": page_rows[-1][0] if page_rows else 0,
            "cursor": snapshot_cursor,
            "has_more": has_more,
            "resync": bool(resync),
        })

    new_rows = db.q(
        select_sql + " AND m.id>? ORDER BY m.id ASC LIMIT ?",
        (job_id, after_id, limit),
    ).fetchall()
    new_messages = serialize(new_rows)

    changed_rows = db.q(
        select_sql + " AND m.change_seq>? AND m.id<=? ORDER BY m.change_seq ASC LIMIT 501",
        (job_id, since, after_id),
    ).fetchall()
    changed_messages = serialize(changed_rows)
    # If the change batch is capped, advance only to its final item so no edits are skipped.
    next_cursor = (
        max(since, int(changed_rows[499][20] or 0))
        if len(changed_rows) > 500
        else max(since, snapshot_cursor)
    )
    last_id = max([after_id, *(message["id"] for message in new_messages)])
    return jsonify({
        "messages": new_messages,
        "changed": changed_messages[:500],
        "last_id": last_id,
        "cursor": next_cursor,
        "has_more": False,
        "resync": False,
    })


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
        return jsonify({"msg": tr("chat.attachment.none")}),404
    attachment_url = row[0]
    prefix = "/uploads/chat/"
    if not attachment_url.startswith(prefix):
        return jsonify({"msg": tr("chat.attachment.bad_url")}),400
    filename = attachment_url[len(prefix):]
    if not filename or "/" in filename or "\\" in filename:
        return jsonify({"msg": tr("chat.attachment.bad_name")}),400
    filepath = os.path.join(CHAT_UPLOAD_DIR, filename)
    if not os.path.isfile(filepath):
        return jsonify({"msg": tr("chat.attachment.missing")}),404
    return _send_chat_file(filename)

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
        return jsonify({"msg": tr("chat.file.not_found")}), 404
    return _send_chat_file(filename)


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

    
    uid = request.uid
    items = db.q(
        """SELECT m.id,m.job_id,m.sender_id,m.receiver_id,m.message,m.sent_at,m.read_at,j.title,
                  o.username, o.first_name, o.last_name, COALESCE(o.avatar_url,''), o.id,
                  m.attachment_type, m.attachment_name, m.deleted_at, j.status,
                  (SELECT COUNT(*) FROM messages u
                    WHERE u.job_id=m.job_id AND u.receiver_id=? AND u.read_at IS NULL) AS unread
           FROM messages m
           JOIN jobs j ON j.id=m.job_id
           LEFT JOIN users o ON o.id = CASE WHEN j.user_id=? THEN j.worker_id ELSE j.user_id END
           WHERE j.worker_id IS NOT NULL
             AND j.status NOT IN ('active', 'blocked')
             AND (j.user_id=? OR j.worker_id=?)
             AND m.id IN (
               SELECT MAX(m2.id) FROM messages m2
               WHERE m2.sender_id=? OR m2.receiver_id=?
               GROUP BY m2.job_id
           )
           ORDER BY m.id DESC LIMIT 100""",
        (uid, uid, uid, uid, uid, uid),
    ).fetchall()
    result=[]
    for x in items:
        deleted = bool(x[15])
        result.append({
            "job_id":x[1],"sender_id":x[2],"receiver_id":x[3],
            "message": "" if deleted else (x[4] or ""),
            "sent_at":x[5],"read_at":x[6],"title":x[7],
            "other_username":x[8] or "",
            "other_name": " ".join(part for part in (x[9], x[10]) if part).strip(),
            "other_avatar_url": x[11] or "",
            "other_id": x[12],
            "attachment_type": "" if deleted else (x[13] or ""),
            "attachment_name": "" if deleted else (x[14] or ""),
            "deleted": deleted,
            "job_status": x[16] or "",
            "unread":int(x[17] or 0),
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
            return jsonify({"msg":tr("chat.presence.job_required")}),403

        chat_job = _chat_participant(presence_job_id, request.uid)
        if not chat_job or user_id not in chat_job:
            return jsonify({"msg":tr("chat.presence.forbidden")}),403

    row = db.q("SELECT last_seen_at FROM users WHERE id=?", (user_id,)).fetchone()
    if not row:
        return jsonify({"msg":tr("chat.user_not_found")}),404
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
        return jsonify({"msg":tr("chat.no_access")}),403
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
