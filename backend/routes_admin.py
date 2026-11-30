"""Admin dashboard and management routes."""

import datetime
import math
import re
from flask import jsonify, request
from werkzeug.security import generate_password_hash

from database import db
from core import (
    CHAT_UPLOAD_DIR,
    JOB_UPLOAD_DIR,
    PORTFOLIO_UPLOAD_DIR,
    PROFILE_UPLOAD_DIR,
    _active_block_row,
    _remove_stored_upload,
    admin_audit,
    admin_required,
    app,
    create_notification,
    rows,
)
from job_helpers import _job_image_urls

@app.route("/admin/overview")
@admin_required
def admin_overview():
    users = db.q(
        """SELECT id, username, first_name, last_name, email, birthday, bio, skills, role, created_at,
                  average_rating, COALESCE(balance,0),
                  CASE WHEN EXISTS(
                      SELECT 1 FROM user_blocks ub
                      WHERE ub.user_id=users.id AND ub.active=1
                        AND (ub.expires_at IS NULL OR ub.expires_at>?)
                        AND ub.block_type='full'
                  ) THEN 1 ELSE 0 END
           FROM users ORDER BY id DESC""",
        (datetime.datetime.now(datetime.timezone.utc).isoformat(),)
    ).fetchall()
    jobs = db.q(
        """SELECT j.id,j.title,j.price,j.currency,j.location,j.status,j.created_at,
                  u.username AS creator_username,w.username AS worker_username
           FROM jobs j
           LEFT JOIN users u ON u.id=j.user_id
           LEFT JOIN users w ON w.id=j.worker_id
           ORDER BY j.id DESC"""
    ).fetchall()
    services = db.q(
        """SELECT s.id,s.name,s.parent_id,p.name AS parent_name,s.created_by
           FROM services s
           LEFT JOIN services p ON p.id=s.parent_id
           ORDER BY s.id DESC"""
    ).fetchall()
    ratings = db.q(
        """SELECT r.id,r.job_id,r.score,r.comment,r.created_at,
                  f.username AS from_username,t.username AS to_username
           FROM ratings r
           LEFT JOIN users f ON f.id=r.from_user
           LEFT JOIN users t ON t.id=r.to_user
           ORDER BY r.id DESC"""
    ).fetchall()
    reports = db.q(
        """SELECT r.id,r.job_id,r.message_id,r.reason,r.details,r.status,r.created_at,
                  f.username AS reporter_username,t.username AS reported_username,
                  m.attachment_url,m.attachment_name,m.attachment_type
           FROM reports r
           LEFT JOIN users f ON f.id=r.reporter_id
           LEFT JOIN users t ON t.id=r.reported_user_id
           LEFT JOIN messages m ON m.id=r.message_id
           ORDER BY r.id DESC"""
    ).fetchall()
    commission_row=db.q("SELECT value FROM platform_settings WHERE key='commission_percent'").fetchone()
    commission_percent=float(commission_row[0]) if commission_row else 2.0
    return jsonify({
        "settings":{"commission_percent":commission_percent},
        "stats":{
            "users":len(users),"jobs":len(jobs),
            "active_jobs":sum(1 for j in jobs if str(j[5]).lower()=="active"),
            "finished_jobs":sum(1 for j in jobs if str(j[5]).lower()=="finished"),
            "services":len(services),"ratings":len(ratings),"reports":len(reports),
            "pending_reports":sum(1 for r in reports if str(r[5]).lower() in ("open","reviewing")),
            "blocked_jobs":sum(1 for j in jobs if str(j[5]).lower()=="blocked"),
            "admins":sum(1 for u in users if str(u[8]).lower()=="admin"),
            "blocked_users":sum(1 for u in users if int(u[12] or 0)==1),
        },
        "users":rows(users,["id","username","first_name","last_name","email","birthday","bio","skills","role","created_at","average_rating","balance","is_blocked"]),
        "jobs":rows(jobs,["id","title","price","currency","location","status","created_at","creator_username","worker_username"]),
        "services":rows(services,["id","name","parent_id","parent_name","created_by"]),
        "ratings":rows(ratings,["id","job_id","score","comment","created_at","from_username","to_username"]),
        "reports":rows(reports,["id","job_id","message_id","reason","details","status","created_at","reporter_username","reported_username","attachment_url","attachment_name","attachment_type"]),
    })


@app.route("/admin/analytics")
@admin_required
def admin_analytics():
    payments = db.q(
        """SELECT status, COUNT(*), COALESCE(SUM(amount),0)
           FROM payments GROUP BY status"""
    ).fetchall()
    wallet = db.q(
        "SELECT COALESCE(balance,0), COALESCE(escrow_balance,0) FROM platform_wallet WHERE id=1"
    ).fetchone()
    tx = db.q(
        """SELECT type, COUNT(*),
                  COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0),
                  COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END),0)
           FROM wallet_transactions GROUP BY type"""
    ).fetchall()
    top_services = db.q(
        """SELECT COALESCE(s.name, NULLIF(j.custom_service,''), 'Noma'), COUNT(*)
           FROM jobs j
           LEFT JOIN services s ON s.id=j.service_id
           GROUP BY COALESCE(s.id, NULLIF(j.custom_service,''))
           ORDER BY COUNT(*) DESC LIMIT 8"""
    ).fetchall()
    return jsonify({
        "payments":[{"status":x[0],"count":x[1],"amount":float(x[2] or 0)} for x in payments],
        "wallet":{"balance":float(wallet[0] or 0) if wallet else 0,"escrow_balance":float(wallet[1] or 0) if wallet else 0},
        "transactions":[{"type":x[0],"count":x[1],"inflow":float(x[2] or 0),"outflow":float(x[3] or 0)} for x in tx],
        "top_services":[{"name":x[0],"total":x[1]} for x in top_services],
    })


@app.route("/admin/finance")
@admin_required
def admin_finance():
    transactions = db.q(
        """SELECT wt.id,wt.user_id,u.username,wt.type,wt.amount,wt.balance_after,wt.job_id,wt.description,wt.created_at
           FROM wallet_transactions wt
           LEFT JOIN users u ON u.id=wt.user_id
           ORDER BY wt.id DESC LIMIT 100"""
    ).fetchall()
    payments = db.q(
        """SELECT p.id,p.job_id,p.amount,p.currency,p.status,p.provider,p.created_at,p.paid_at,p.released_at,p.refunded_at,
                  payer.username,payee.username
           FROM payments p
           LEFT JOIN users payer ON payer.id=p.payer_id
           LEFT JOIN users payee ON payee.id=p.payee_id
           ORDER BY p.id DESC LIMIT 100"""
    ).fetchall()
    wallet=db.q("SELECT COALESCE(balance,0),COALESCE(escrow_balance,0) FROM platform_wallet WHERE id=1").fetchone()
    return jsonify({
        "wallet":{"balance":float(wallet[0] or 0) if wallet else 0,"escrow_balance":float(wallet[1] or 0) if wallet else 0},
        "transactions":[
            {"id":x[0],"user_id":x[1],"username":x[2] or "—","type":x[3],"amount":float(x[4] or 0),
             "balance_after":float(x[5] or 0),"job_id":x[6],"description":x[7],"created_at":x[8]}
            for x in transactions
        ],
        "payments":[
            {"id":x[0],"job_id":x[1],"amount":float(x[2] or 0),"currency":x[3],"status":x[4],"provider":x[5],
             "created_at":x[6],"paid_at":x[7],"released_at":x[8],"refunded_at":x[9],
             "payer_username":x[10] or "—","payee_username":x[11] or "—"}
            for x in payments
        ],
    })


@app.route("/admin/audit-log")
@admin_required
def admin_audit_log():
    try:
        page=max(1,int(request.args.get("page",1)))
        limit=min(100,max(10,int(request.args.get("limit",25))))
    except (TypeError,ValueError):
        return jsonify({"msg":"Pagination parametrlari noto‘g‘ri"}),400
    search=str(request.args.get("q","")).strip()[:100]
    where=""
    params=[]
    if search:
        where="WHERE a.action LIKE ? OR a.target_type LIKE ? OR a.details LIKE ? OR u.username LIKE ?"
        value=f"%{search}%"
        params=[value,value,value,value]
    total=db.q(
        f"SELECT COUNT(*) FROM admin_audit_log a LEFT JOIN users u ON u.id=a.admin_id {where}",
        tuple(params)
    ).fetchone()[0]
    items=db.q(
        f"""SELECT a.id,a.action,a.target_type,a.target_id,a.details,a.created_at,u.username
            FROM admin_audit_log a
            LEFT JOIN users u ON u.id=a.admin_id
            {where}
            ORDER BY a.id DESC LIMIT ? OFFSET ?""",
        tuple(params+[limit,(page-1)*limit])
    ).fetchall()
    return jsonify({
        "items":rows(items,["id","action","target_type","target_id","details","created_at","admin_username"]),
        "page":page,"limit":limit,"total":total,"pages":max(1,(total+limit-1)//limit)
    })


@app.route("/admin/search")
@admin_required
def admin_search():
    q=str(request.args.get("q","")).strip()[:100]
    if len(q)<2:
        return jsonify({"users":[],"jobs":[],"services":[],"reports":[]})
    like=f"%{q}%"
    users=db.q(
        """SELECT id,username,first_name,last_name,email,role,
                  CASE WHEN EXISTS(
                      SELECT 1 FROM user_blocks ub
                      WHERE ub.user_id=users.id AND ub.active=1
                        AND (ub.expires_at IS NULL OR ub.expires_at>?)
                        AND ub.block_type='full'
                  ) THEN 1 ELSE 0 END
           FROM users WHERE username LIKE ? OR email LIKE ? OR first_name LIKE ? OR last_name LIKE ?
           ORDER BY id DESC LIMIT 12""",
        (datetime.datetime.now(datetime.timezone.utc).isoformat(),like,like,like,like)
    ).fetchall()
    jobs=db.q(
        """SELECT j.id,j.title,j.status,u.username
           FROM jobs j LEFT JOIN users u ON u.id=j.user_id
           WHERE j.title LIKE ? OR j.description LIKE ? OR u.username LIKE ?
           ORDER BY j.id DESC LIMIT 12""",(like,like,like)
    ).fetchall()
    services=db.q("SELECT id,name,parent_id FROM services WHERE name LIKE ? ORDER BY id DESC LIMIT 12",(like,)).fetchall()
    reports=db.q(
        """SELECT r.id,r.reason,r.details,r.status,u.username
           FROM reports r LEFT JOIN users u ON u.id=r.reporter_id
           WHERE r.reason LIKE ? OR r.details LIKE ? OR u.username LIKE ?
           ORDER BY r.id DESC LIMIT 12""",(like,like,like)
    ).fetchall()
    return jsonify({
        "users":[{"id":x[0],"username":x[1],"name":f"{x[2] or ''} {x[3] or ''}".strip(),"email":x[4],"role":x[5],"is_blocked":int(x[6] or 0)} for x in users],
        "jobs":[{"id":x[0],"title":x[1],"status":x[2],"username":x[3] or ""} for x in jobs],
        "services":[{"id":x[0],"name":x[1],"parent_id":x[2]} for x in services],
        "reports":[{"id":x[0],"reason":x[1],"details":x[2],"status":x[3],"username":x[4] or ""} for x in reports],
    })


@app.route("/admin/user/<int:user_id>/status", methods=["PATCH"])
@admin_required
def admin_user_status(user_id):
    value=(request.json or {}).get("is_blocked")
    blocked=value is True or str(value).lower() in ("1","true","yes")
    if user_id==int(request.uid):
        return jsonify({"msg":"O‘zingizni bloklay olmaysiz."}),400
    target=db.q("SELECT id,role,username FROM users WHERE id=?",(user_id,)).fetchone()
    if not target:
        return jsonify({"msg":"Foydalanuvchi topilmadi."}),404
    if target[1]=="admin" and blocked:
        return jsonify({"msg":"Administrator hisobini bloklash mumkin emas."}),400
    existing=_active_block_row(user_id,"full")
    if blocked:
        if existing:
            return jsonify({"msg":"To‘liq block allaqachon mavjud.","block_id":existing[0]}),409
        now=datetime.datetime.now(datetime.timezone.utc)
        result=db.q(
            "INSERT INTO user_blocks(user_id,block_type,reason,duration_minutes,created_at,expires_at,active,created_by) VALUES(?,?,?,?,?,?,1,?)",
            (user_id,"full","Administrator tomonidan berilgan to‘liq blok.",None,now.isoformat(),None,request.uid)
        )
        block_id=result.lastrowid; result.close()
        db.q("UPDATE users SET is_blocked=1 WHERE id=?", (user_id,)).close()
        admin_audit("user_block_created","user",user_id,f"full: legacy endpoint")
        create_notification(user_id,"account_moderation","Hisobingiz to‘liq bloklandi","Administrator hisobingizni to‘liq blokladi. Sabab: Administrator tomonidan berilgan to‘liq blok. Appeal yuborish uchun Appeals bo‘limiga kiring.","/appeals")
        return jsonify({"msg":"Foydalanuvchi bloklandi.","block_id":block_id})
    if not existing:
        db.q("UPDATE users SET is_blocked=0 WHERE id=?",(user_id,)).close()
        return jsonify({"msg":"Faol to‘liq block topilmadi."})
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE user_blocks SET active=0,lifted_at=?,lifted_by=? WHERE id=?",(now,request.uid,existing[0])).close()
    if not _active_block_row(user_id, "full"):
        db.q("UPDATE users SET is_blocked=0 WHERE id=?", (user_id,)).close()
    admin_audit("user_block_lifted","user",user_id,f"block={existing[0]}: legacy endpoint")
    create_notification(user_id,"account_moderation","To‘liq block olib tashlandi","Administrator to‘liq blokni olib tashladi.","/appeals")
    return jsonify({"msg":"Foydalanuvchi qayta faollashtirildi."})


@app.route("/admin/settings/commission", methods=["PATCH"])
@admin_required
def admin_update_commission():
    d = request.json or {}
    try:
        value = float(d.get("commission_percent"))
    except (TypeError, ValueError):
        return jsonify({"msg": "Komissiya foizi noto‘g‘ri kiritildi."}), 400

    if not math.isfinite(value) or value < 0 or value > 100:
        return jsonify({"msg": "Komissiya 0% dan 100% gacha bo‘lishi kerak."}), 400

    value = round(value, 2)
    db.q(
        """INSERT INTO platform_settings(key,value) VALUES('commission_percent',?)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value""",
        (str(value),)
    ).close()
    admin_audit("commission_update","settings",None,f"commission_percent={value:g}")

    return jsonify({"ok": True, "msg": f"Platforma komissiyasi {value:g}% ga o‘zgartirildi.", "commission_percent": value})


@app.route("/admin/user-role", methods=["PATCH"])
@admin_required
def admin_user_role():
    d = request.json or {}
    user_id = d.get("user_id")
    role = str(d.get("role", "")).strip().lower()
    try:
        user_id = int(user_id)
    except (TypeError, ValueError):
        return jsonify({"msg": "Foydalanuvchi ID raqami noto‘g‘ri."}), 400

    if role not in ("user", "admin"):
        return jsonify({"msg": "Foydalanuvchi ID raqami va roli to‘g‘ri ko‘rsatilishi kerak."}), 400

    if user_id == int(request.uid):
        return jsonify({"msg": "Bu yerdan o‘zingizning administrator rolingizni o‘zgartira olmaysiz."}), 400

    target = db.q("SELECT id, role FROM users WHERE id=?", (user_id,)).fetchone()
    if not target:
        return jsonify({"msg": "Foydalanuvchi topilmadi."}), 404

    db.q("UPDATE users SET role=?, token_version=COALESCE(token_version,0)+1 WHERE id=?", (role, user_id)).close()
    admin_audit("user_role_update","user",user_id,f"role={role}")
    return jsonify({"msg": "Foydalanuvchi roli yangilandi."})


@app.route("/admin/user/<int:user_id>", methods=["PATCH"])
@admin_required
def admin_update_user(user_id):
    d = request.json or {}

    target = db.q(
        "SELECT id, username, email, role FROM users WHERE id=?",
        (user_id,)
    ).fetchone()

    if not target:
        return jsonify({"msg": "Foydalanuvchi topilmadi."}), 404

    username = str(d.get("username", "")).strip()
    email = str(d.get("email", "")).strip().lower()
    first_name = str(d.get("first_name", "")).strip()
    last_name = str(d.get("last_name", "")).strip()
    birthday = str(d.get("birthday", "")).strip()
    bio = str(d.get("bio", "")).strip()
    skills = str(d.get("skills", "")).strip()
    password = str(d.get("password", ""))

    if not username or not email:
        return jsonify({"msg": "Foydalanuvchi nomi va elektron pochta bo‘sh bo‘lishi mumkin emas."}), 400
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", username):
        return jsonify({"msg": "Foydalanuvchi nomi 3–32 belgidan iborat bo‘lishi kerak."}), 400
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
        return jsonify({"msg": "Elektron pochta manzili noto‘g‘ri."}), 400
    if len(first_name) > 100 or len(last_name) > 100 or len(birthday) > 32 or len(bio) > 2000 or len(skills) > 2000:
        return jsonify({"msg": "Foydalanuvchi ma'lumotlaridan biri juda uzun."}), 400

    duplicate = db.q(
        """SELECT id FROM users
           WHERE (username=? OR email=?) AND id!=?""",
        (username, email, user_id)
    ).fetchone()

    if duplicate:
        return jsonify({"msg": "Bu foydalanuvchi nomi yoki elektron pochta boshqa foydalanuvchida mavjud."}), 409

    if password:
        if len(password) < 8 or len(password) > 256:
            return jsonify({"msg": "Yangi parol 8–256 belgidan iborat bo‘lishi kerak."}), 400

        hashed = generate_password_hash(password)
        db.q(
            """UPDATE users
               SET username=?, email=?, first_name=?, last_name=?, birthday=?,
                   bio=?, skills=?, password=?, token_version=COALESCE(token_version,0)+1
               WHERE id=?""",
            (username, email, first_name, last_name, birthday, bio, skills, hashed, user_id)
        ).close()
    else:
        db.q(
            """UPDATE users
               SET username=?, email=?, first_name=?, last_name=?, birthday=?,
                   bio=?, skills=?
               WHERE id=?""",
            (username, email, first_name, last_name, birthday, bio, skills, user_id)
        ).close()

    admin_audit("user_update","user",user_id,f"@{username}")
    return jsonify({"msg": "Foydalanuvchi ma'lumotlari yangilandi."})


@app.route("/admin/user/<int:user_id>", methods=["DELETE"])
@admin_required
def admin_delete_user(user_id):
    if user_id == int(request.uid):
        return jsonify({"msg": "O'zingizni o'chira olmaysiz."}), 400

    target = db.q("SELECT id, role FROM users WHERE id=?", (user_id,)).fetchone()
    if not target:
        return jsonify({"msg": "Foydalanuvchi topilmadi."}), 404

    if target[1] == "admin":
        return jsonify({"msg": "Boshqa administratorni o‘chirish uchun avval uning rolini foydalanuvchiga o‘zgartiring."}), 400

    held_payment = db.q(
        "SELECT id FROM payments WHERE (payer_id=? OR payee_id=?) AND status='held' LIMIT 1",
        (user_id, user_id),
    ).fetchone()
    if held_payment:
        return jsonify({"msg": "Bu foydalanuvchiga tegishli waiting to‘lovi mavjud. Avval ishni refund yoki yakunlash orqali hal qiling."}), 409

    # Payme deposits reference users(id). Keep every record where money moved, may still move, or needs review.
    has_deposit_table = bool(db.q(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='wallet_deposits'"
    ).fetchone())
    if has_deposit_table and db.q(
        """SELECT 1 FROM wallet_deposits
           WHERE user_id=? AND (status IN ('pending','processing','credited','reversed') OR review_required=1)
           LIMIT 1""",
        (user_id,),
    ).fetchone():
        return jsonify({"msg": "Bu foydalanuvchida Payme orqali to‘ldirish tarixi yoki kutilayotgan to‘lov bor. Moliyaviy yozuvlarni saqlash uchun hisobni o‘chirish o‘rniga bloklang."}), 409

    profile_files_to_remove = []
    profile_row = db.q("SELECT avatar_url FROM users WHERE id=?", (user_id,)).fetchone()
    if profile_row and profile_row[0]:
        profile_files_to_remove.append(profile_row[0])

    for row in db.q(
        "SELECT file_url,image_url FROM portfolio_items WHERE user_id=?",
        (user_id,),
    ).fetchall():
        profile_files_to_remove.extend([row[0], row[1]])

    for row in db.q(
        """SELECT m.attachment_url
           FROM messages m
           LEFT JOIN jobs j ON j.id=m.job_id
           WHERE (m.sender_id=? OR m.receiver_id=? OR j.user_id=? OR j.worker_id=?)
             AND m.attachment_url!=''""",
        (user_id, user_id, user_id, user_id),
    ).fetchall():
        if row[0]:
            profile_files_to_remove.append(row[0])

    for row in db.q(
        "SELECT url FROM job_images WHERE job_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?)",
        (user_id, user_id),
    ).fetchall():
        if row[0]:
            profile_files_to_remove.append(row[0])

    conn = db.get_connection()
    try:
        cur = conn.cursor()
        cur.execute("DELETE FROM job_images WHERE job_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?)", (user_id, user_id))
        cur.execute("DELETE FROM messages WHERE sender_id=? OR receiver_id=?", (user_id, user_id))
        cur.execute("DELETE FROM ratings WHERE from_user=? OR to_user=?", (user_id, user_id))
        cur.execute("DELETE FROM job_proposals WHERE worker_id=? OR job_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?)", (user_id, user_id, user_id))
        cur.execute("DELETE FROM favorites WHERE user_id=? OR (target_type='user' AND target_id=?) OR (target_type='job' AND target_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?))", (user_id, user_id, user_id, user_id))
        cur.execute("DELETE FROM portfolio_items WHERE user_id=?", (user_id,))
        cur.execute("DELETE FROM notifications WHERE user_id=?", (user_id,))
        cur.execute("DELETE FROM reports WHERE reporter_id=? OR reported_user_id=? OR job_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?)", (user_id, user_id, user_id, user_id))
        cur.execute("DELETE FROM appeals WHERE user_id=? OR block_id IN (SELECT id FROM user_blocks WHERE user_id=?)", (user_id, user_id))
        cur.execute("DELETE FROM user_blocks WHERE user_id=?", (user_id,))
        cur.execute("DELETE FROM typing_states WHERE user_id=?", (user_id,))
        cur.execute("DELETE FROM job_services WHERE job_id IN (SELECT id FROM jobs WHERE user_id=? OR worker_id=?)", (user_id, user_id))
        cur.execute("DELETE FROM jobs WHERE user_id=? OR worker_id=?", (user_id, user_id))
        cur.execute("UPDATE services SET created_by=NULL WHERE created_by=?", (user_id,))
        if has_deposit_table:  # only deposits where no money moved (failed/expired/declined/cancelled) remain here
            cur.execute(
                "DELETE FROM wallet_deposits WHERE user_id=? AND status IN ('failed','expired','declined','cancelled') "
                "AND review_required=0",
                (user_id,),
            )
        cur.execute("DELETE FROM users WHERE id=?", (user_id,))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    for stored_url in set(profile_files_to_remove):
        _remove_stored_upload(stored_url, "/uploads/profile_pictures/", PROFILE_UPLOAD_DIR)
        _remove_stored_upload(stored_url, "/uploads/portfolio/", PORTFOLIO_UPLOAD_DIR)
        _remove_stored_upload(stored_url, "/uploads/chat/", CHAT_UPLOAD_DIR)
        _remove_stored_upload(stored_url, "/uploads/jobs/", JOB_UPLOAD_DIR)

    admin_audit("user_delete","user",user_id,"Admin foydalanuvchini o‘chirdi.")
    return jsonify({"msg": "Foydalanuvchi va unga bog'liq ma'lumotlar o'chirildi."})


@app.route("/admin/job/<int:job_id>", methods=["PATCH"])
@admin_required
def admin_update_job(job_id):
    d = request.json or {}
    status = str(d.get("status", "")).strip().lower()
    allowed = {"active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"}

    if status not in allowed:
        return jsonify({"msg": "Ish holati noto‘g‘ri."}), 400

    job = db.q("SELECT id FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": "Ish topilmadi."}), 404

    job_state = db.q("SELECT worker_id FROM jobs WHERE id=?", (job_id,)).fetchone()
    worker_id = job_state[0] if job_state else None
    held_payment = db.q(
        "SELECT id FROM payments WHERE job_id=? AND status='held' LIMIT 1",
        (job_id,),
    ).fetchone()

    if status in {"payment_pending", "accepted", "pending_finish", "finished"} and not worker_id:
        return jsonify({"msg": "Bu holatni tanlash uchun avval ishga bajaruvchi biriktirilishi kerak."}), 400

    if held_payment and status in {"active", "blocked"}:
        refund_payment = app.config.get("FINJOB_REFUND_PAYMENT")
        if refund_payment:
            ok, message, _ = refund_payment(job_id)
            if not ok:
                return jsonify({"msg": message}), 400

    if status == "active":
        db.q("UPDATE jobs SET status='active', worker_id=NULL, finished_at=NULL WHERE id=?", (job_id,)).close()
    elif status == "payment_pending":
        db.q("UPDATE jobs SET status='payment_pending', finished_at=NULL WHERE id=?", (job_id,)).close()
    elif status == "accepted":
        db.q("UPDATE jobs SET status='accepted', finished_at=NULL WHERE id=?", (job_id,)).close()
    elif status == "pending_finish":
        db.q("UPDATE jobs SET status='pending_finish', finished_at=NULL WHERE id=?", (job_id,)).close()
    elif status == "blocked":
        db.q(
            "UPDATE jobs SET status='blocked', finished_at=NULL, owner_finished=0, worker_finished=0 WHERE id=?",
            (job_id,),
        ).close()
    else:
        finished_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        db.q("UPDATE jobs SET status='finished', finished_at=? WHERE id=?", (finished_at, job_id)).close()
        release_payment = app.config.get("FINJOB_RELEASE_PAYMENT")
        if release_payment:
            ok, message, _ = release_payment(job_id)
            if not ok:
                db.q("UPDATE jobs SET status='accepted', finished_at=NULL WHERE id=?", (job_id,)).close()
                return jsonify({"msg": message}), 400

    admin_audit("job_status_update","job",job_id,f"status={status}")
    return jsonify({"msg": "Ish holati yangilandi."})


@app.route("/admin/job/<int:job_id>", methods=["DELETE"])
@admin_required
def admin_delete_job(job_id):
    job = db.q("SELECT id FROM jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        return jsonify({"msg": "Ish topilmadi."}), 404

    held_payment = db.q("SELECT id FROM payments WHERE job_id=? AND status='held' LIMIT 1", (job_id,)).fetchone()
    if held_payment:
        return jsonify({"msg": "Bu ishda waiting to‘lovi bor. Avval refund qiling yoki shikoyatni admin orqali hal qiling."}), 409

    attachment_urls_to_remove = [
        row[0]
        for row in db.q("SELECT attachment_url FROM messages WHERE job_id=? AND attachment_url!=''", (job_id,)).fetchall()
        if row[0]
    ]
    job_image_urls = _job_image_urls(job_id)
    conn = db.get_connection()
    try:
        cur = conn.cursor()
        cur.execute("DELETE FROM job_images WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM messages WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM ratings WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM job_proposals WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM favorites WHERE target_type='job' AND target_id=?", (job_id,))
        cur.execute("DELETE FROM reports WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM typing_states WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM job_services WHERE job_id=?", (job_id,))
        cur.execute("DELETE FROM jobs WHERE id=?", (job_id,))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    for attachment_url in attachment_urls_to_remove:
        _remove_stored_upload(attachment_url, "/uploads/chat/", CHAT_UPLOAD_DIR)
    for image_url in job_image_urls:
        _remove_stored_upload(image_url, "/uploads/jobs/", JOB_UPLOAD_DIR)

    admin_audit("job_delete","job",job_id,"Admin jobni o‘chirdi.")
    return jsonify({"msg": "Ish o‘chirildi."})


@app.route("/admin/service", methods=["POST"])
@admin_required
def admin_create_service():
    d = request.json or {}
    name = str(d.get("name", "")).strip()
    parent_id = d.get("parent_id")

    if not name:
        return jsonify({"msg": "Xizmat nomi kiritilishi kerak."}), 400

    if parent_id in ("", None):
        parent_id = None
    else:
        try:
            parent_id = int(parent_id)
        except (TypeError, ValueError):
            return jsonify({"msg": "Ota kategoriya noto'g'ri."}), 400

        parent = db.q("SELECT id FROM services WHERE id=?", (parent_id,)).fetchone()
        if not parent:
            return jsonify({"msg": "Ota kategoriya topilmadi."}), 404

    duplicate = db.q(
        "SELECT id FROM services WHERE name=? AND parent_id IS ?",
        (name, parent_id)
    ).fetchone()
    if duplicate:
        return jsonify({"msg": "Bunday xizmat allaqachon mavjud."}), 409

    result = db.q(
        "INSERT INTO services(name,parent_id,created_by) VALUES(?,?,?)",
        (name, parent_id, request.uid)
    )
    new_id = result.lastrowid
    result.close()

    admin_audit("service_create","service",new_id,name)
    return jsonify({"msg": "Xizmat qo‘shildi.", "id": new_id}), 201


@app.route("/admin/service/<int:service_id>", methods=["DELETE"])
@admin_required
def admin_delete_service(service_id):
    service = db.q("SELECT id FROM services WHERE id=?", (service_id,)).fetchone()
    if not service:
        return jsonify({"msg": "Xizmat topilmadi."}), 404

    child = db.q("SELECT id FROM services WHERE parent_id=? LIMIT 1", (service_id,)).fetchone()
    if child:
        return jsonify({"msg": "Avval uning ichidagi xizmatlarni o'chiring."}), 409

    used = db.q(
        "SELECT id FROM jobs WHERE service_id=? OR id IN (SELECT job_id FROM job_services WHERE service_id=?) LIMIT 1",
        (service_id, service_id)
    ).fetchone()
    if used:
        return jsonify({"msg": "Bu xizmat mavjud joblarda ishlatilgan, o'chirib bo'lmaydi."}), 409

    db.q("DELETE FROM services WHERE id=?", (service_id,)).close()
    admin_audit("service_delete","service",service_id,"Admin xizmatni o‘chirdi.")
    return jsonify({"msg": "Xizmat o‘chirildi."})


@app.route("/admin/rating/<int:rating_id>", methods=["DELETE"])
@admin_required
def admin_delete_rating(rating_id):
    rating = db.q("SELECT id FROM ratings WHERE id=?", (rating_id,)).fetchone()
    if not rating:
        return jsonify({"msg": "Baho topilmadi."}), 404

    target = db.q("SELECT to_user FROM ratings WHERE id=?", (rating_id,)).fetchone()
    db.q("DELETE FROM ratings WHERE id=?", (rating_id,)).close()

    if target:
        average = db.q(
            "SELECT COALESCE(AVG(score), 0) FROM ratings WHERE to_user=?",
            (target[0],)
        ).fetchone()[0]
        db.q("UPDATE users SET average_rating=? WHERE id=?", (round(float(average), 2), target[0])).close()

    admin_audit("rating_delete","rating",rating_id,"Admin bahoni o‘chirdi.")
    return jsonify({"msg": "Baho o‘chirildi."})
