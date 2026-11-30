"""Job helpers shared by job and admin routes: validation, images, deadlines."""

import datetime
import hashlib
import hmac
import io
import json
import math
import os
import time
import uuid
from PIL import Image, ImageOps, UnidentifiedImageError
from flask import jsonify, request

from database import db
from core import JOB_UPLOAD_DIR, app

JOB_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
MAX_JOB_IMAGES = 5
MAX_JOB_IMAGE_SIZE = 5 * 1024 * 1024
MAX_JOB_IMAGE_DIMENSION = 1920


def _prepare_job_images(files):
    """Validate uploaded job images and re-encode them as WEBP bytes.

    Returns (list_of_bytes, error_message). Nothing is written to disk here so a
    failed validation never leaves orphan files behind.
    """
    files = [f for f in files if f and f.filename]
    if len(files) > MAX_JOB_IMAGES:
        return None, f"Ko‘pi bilan {MAX_JOB_IMAGES} ta rasm yuklash mumkin"

    prepared = []
    for upload in files:
        extension = upload.filename.rsplit(".", 1)[-1].lower() if "." in upload.filename else ""
        if extension not in JOB_IMAGE_EXTENSIONS:
            return None, "Faqat PNG, JPG, JPEG yoki WEBP rasm yuklash mumkin"

        upload.seek(0, os.SEEK_END)
        size = upload.tell()
        upload.seek(0)
        if size > MAX_JOB_IMAGE_SIZE:
            return None, "Har bir rasm hajmi 5 MB dan oshmasligi kerak"

        try:
            Image.MAX_IMAGE_PIXELS = 20_000_000
            with Image.open(upload.stream) as probe:
                probe.verify()
            upload.stream.seek(0)
            with Image.open(upload.stream) as source:
                picture = ImageOps.exif_transpose(source)
                if picture.width * picture.height > 20_000_000:
                    return None, "Rasm o‘lchami juda katta"
                if picture.mode not in ("RGB", "RGBA"):
                    picture = picture.convert("RGBA" if "A" in picture.getbands() else "RGB")
                picture.thumbnail((MAX_JOB_IMAGE_DIMENSION, MAX_JOB_IMAGE_DIMENSION))
                buffer = io.BytesIO()
                picture.save(buffer, "WEBP", quality=82, method=6)
                prepared.append(buffer.getvalue())
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
            return None, "Yuklangan fayl haqiqiy rasm emas"

    return prepared, None


JOB_IMAGE_LINK_HOURS = 12


def _job_image_signature(path, expires):
    key = str(app.config["SECRET_KEY"]).encode()
    return hmac.new(key, f"{path}|{expires}".encode(), hashlib.sha256).hexdigest()[:40]


def sign_job_image_url(url):
    """Return a time-limited link for a stored job image URL.

    Images are only handed out (signed) to users who can see the job; the file
    route rejects unsigned, tampered or expired links. The expiry is rounded to
    the hour so the same link is reused for an hour and browsers can cache it.
    """
    path = strip_job_image_signature(url)
    if not path:
        return path
    expires = (int(time.time()) // 3600 + JOB_IMAGE_LINK_HOURS + 1) * 3600
    return f"{path}?exp={expires}&sig={_job_image_signature(path, expires)}"


def strip_job_image_signature(url):
    return str(url or "").split("?", 1)[0]


def job_image_link_is_valid(path, expires, signature):
    try:
        expires = int(expires)
    except (TypeError, ValueError):
        return False
    if expires < time.time():
        return False
    return hmac.compare_digest(_job_image_signature(path, expires), str(signature or ""))


def _job_image_urls(job_id):
    return [
        row[0]
        for row in db.q(
            "SELECT url FROM job_images WHERE job_id=? ORDER BY position, id",
            (job_id,),
        ).fetchall()
    ]


def _job_service_labels(job_id):
    return sorted(
        (row[0] or 0, row[1] or "")
        for row in db.q("SELECT service_id, custom_service FROM job_services WHERE job_id=?", (job_id,)).fetchall()
    )


def _read_job_request():
    """Return (data, image_files, error_response) for JSON or multipart job requests."""
    if request.content_type and request.content_type.startswith("multipart/form-data"):
        try:
            d = json.loads(request.form.get("payload") or "{}")
        except (TypeError, ValueError):
            d = None
        if not isinstance(d, dict):
            return None, [], (jsonify({"msg": "Ish ma'lumotlari noto‘g‘ri yuborildi"}), 400)
        return d, request.files.getlist("images"), None
    return request.get_json(silent=True) or {}, [], None


MAX_DEADLINE_DAYS = 730


def _today_iso():
    return datetime.date.today().isoformat()


def _parse_deadline(raw, current=None):
    """Validate an optional YYYY-MM-DD deadline. Returns (value_or_None, error_response).

    A deadline must be today or later and at most two years ahead. When editing,
    an unchanged deadline that has already passed is accepted so the owner can
    save other fields; extending it is the normal way to reopen the job.
    """
    value = str(raw or "").strip()
    if not value:
        return None, None
    try:
        parsed = datetime.date.fromisoformat(value)
    except ValueError:
        return None, (jsonify({"msg": "Muddat sanasi noto‘g‘ri (YYYY-MM-DD)"}), 400)
    value = parsed.isoformat()
    if value == (current or ""):
        return value, None
    today = datetime.date.today()
    if parsed < today:
        return None, (jsonify({"msg": "Muddat bugundan oldin bo‘lishi mumkin emas"}), 400)
    if (parsed - today).days > MAX_DEADLINE_DAYS:
        return None, (jsonify({"msg": "Muddat ko‘pi bilan 2 yil keyin bo‘lishi mumkin"}), 400)
    return value, None


def _deadline_passed(deadline):
    return bool(deadline) and deadline < _today_iso()


def _validate_job_fields(d):
    """Validate the editable job fields. Returns (fields, error_response)."""
    title = str(d.get("title", "")).strip()
    description = str(d.get("description", "")).strip()
    location = str(d.get("location", "")).strip()
    currency = str(d.get("currency", "UZS")).strip().upper()

    raw_service_ids = d.get("service_ids") or []
    if not isinstance(raw_service_ids, list):
        raw_service_ids = [raw_service_ids]

    if not raw_service_ids and d.get("service_id"):
        raw_service_ids = [d.get("service_id")]

    if len(raw_service_ids) > 20:
        return None, (jsonify({"msg": "Bir ishda ko‘pi bilan 20 ta xizmat tanlash mumkin"}), 400)

    valid_service_ids = []
    seen_service_ids = set()

    for raw_service_id in raw_service_ids:
        try:
            service_id = int(raw_service_id)
        except (TypeError, ValueError):
            continue

        if service_id in seen_service_ids:
            continue

        service = db.q("SELECT id FROM services WHERE id=?", (service_id,)).fetchone()
        if service:
            seen_service_ids.add(service_id)
            valid_service_ids.append(service_id)

    raw_custom_services = d.get("custom_services")
    if isinstance(raw_custom_services, list):
        custom_service_values = raw_custom_services
    else:
        custom_service_values = str(d.get("custom_service", "")).split(",")

    if len(custom_service_values) > 20:
        return None, (jsonify({"msg": "Bir ishda ko‘pi bilan 20 ta yangi xizmat nomi bo‘lishi mumkin"}), 400)

    custom_services = []
    seen_custom_services = set()

    for item in custom_service_values:
        custom_service = str(item).strip()
        if len(custom_service) > 120:
            return None, (jsonify({"msg": "Xizmat nomi 120 belgidan oshmasligi kerak"}), 400)
        key = custom_service.casefold()
        if custom_service and key not in seen_custom_services:
            seen_custom_services.add(key)
            custom_services.append(custom_service)

    if not title or not location:
        return None, (jsonify({"msg": "Sarlavha va manzil maydonlarini to‘ldiring"}), 400)

    if len(title) > 160:
        return None, (jsonify({"msg": "Sarlavha 160 belgidan oshmasligi kerak"}), 400)

    if len(description) > 5000:
        return None, (jsonify({"msg": "Tavsif 5000 belgidan oshmasligi kerak"}), 400)

    if len(location) > 300:
        return None, (jsonify({"msg": "Manzil 300 belgidan oshmasligi kerak"}), 400)

    if not valid_service_ids and not custom_services:
        return None, (jsonify({"msg": "Kamida bitta xizmat tanlang yoki yangi xizmat nomini kiriting"}), 400)

    if not d.get("price"):
        return None, (jsonify({"msg": "Narx kiritilishi shart"}), 400)

    try:
        price = float(d["price"])
    except (TypeError, ValueError):
        return None, (jsonify({"msg": "Narx noto'g'ri kiritilgan"}), 400)

    if not math.isfinite(price) or price <= 0 or price > 100000000000:
        return None, (jsonify({"msg": "Narx 0 dan katta va 100 000 000 000 dan oshmasligi kerak"}), 400)

    if currency != "UZS":
        return None, (jsonify({"msg": "Hozircha FinJob to‘lovlari faqat UZS valyutasida ishlaydi"}), 400)

    return {
        "title": title,
        "description": description,
        "location": location,
        "currency": currency,
        "price": price,
        "service_ids": valid_service_ids,
        "custom_services": custom_services,
    }, None


def _save_job_services(job_id, service_ids, custom_services):
    db.q("DELETE FROM job_services WHERE job_id=?", (job_id,)).close()
    for service_id in service_ids:
        db.q(
            "INSERT INTO job_services(job_id,service_id,custom_service) VALUES(?,?,?)",
            (job_id, service_id, ""),
        ).close()
    for custom_service in custom_services:
        db.q(
            "INSERT INTO job_services(job_id,service_id,custom_service) VALUES(?,?,?)",
            (job_id, None, custom_service),
        ).close()


def _store_job_images(job_id, prepared_images, start_position, now_time):
    image_urls = []
    for offset, image_bytes in enumerate(prepared_images):
        filename = f"{job_id}_{uuid.uuid4().hex}.webp"
        with open(os.path.join(JOB_UPLOAD_DIR, filename), "wb") as handle:
            handle.write(image_bytes)
        image_url = f"/uploads/jobs/{filename}"
        db.q(
            "INSERT INTO job_images(job_id,url,position,created_at) VALUES(?,?,?,?)",
            (job_id, image_url, start_position + offset, now_time),
        ).close()
        image_urls.append(image_url)
    return image_urls
