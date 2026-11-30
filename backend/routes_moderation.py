"""Notifications, reports, user blocks and appeals."""

import datetime
from flask import jsonify, request

from database import db
from core import (
    BLOCK_TYPE_LABELS,
    _active_block_row,
    _block_payload,
    admin_audit,
    admin_required,
    app,
    auth,
    create_notification,
)
from reminders import maybe_run_deadline_sweep

@app.route("/notifications")
@auth
def get_notifications():
    maybe_run_deadline_sweep()
    items = db.q(
        """SELECT id,type,title,message,link,is_read,created_at
           FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50""",
        (request.uid,),
    ).fetchall()
    unread = db.q("SELECT COUNT(*) FROM notifications WHERE user_id=? AND is_read=0", (request.uid,)).fetchone()[0]
    return jsonify({"items":[dict(zip(["id","type","title","message","link","is_read","created_at"], item)) for item in items],"unread":unread})


@app.route("/notifications/read", methods=["POST"])
@auth
def read_notifications():
    db.q("UPDATE notifications SET is_read=1 WHERE user_id=?", (request.uid,)).close()
    return jsonify({"msg":"ok"})


@app.route("/notifications/<int:notification_id>/read", methods=["POST"])
@auth
def read_notification(notification_id):
    result = db.q(
        "UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?",
        (notification_id, request.uid),
    )
    updated = result.rowcount
    result.close()
    if updated != 1:
        return jsonify({"msg": "Bildirishnoma topilmadi"}), 404
    unread = db.q("SELECT COUNT(*) FROM notifications WHERE user_id=? AND is_read=0", (request.uid,)).fetchone()[0]
    return jsonify({"msg": "ok", "unread": unread})


@app.route("/report", methods=["POST"])
@auth
def create_report():
    d=request.json or {}
    reason=str(d.get("reason","")).strip()
    details=str(d.get("details","")).strip()
    try:
        job_id=int(d["job_id"]) if d.get("job_id") else None
        reported_user_id=int(d["reported_user_id"]) if d.get("reported_user_id") else None
        message_id=int(d["message_id"]) if d.get("message_id") else None
    except (TypeError,ValueError):
        return jsonify({"msg":"Identifikator noto‘g‘ri"}),400
    if not reason or len(reason)>120:
        return jsonify({"msg":"Shikoyat sababini kiriting"}),400
    if len(details)>2000:
        return jsonify({"msg":"Izoh 2000 belgidan oshmasligi kerak"}),400
    if reported_user_id == request.uid:
        return jsonify({"msg":"O‘zingiz ustingizdan shikoyat qila olmaysiz"}),400

    if message_id:
        message = db.q(
            """SELECT m.sender_id,m.receiver_id,m.job_id
               FROM messages m
               JOIN jobs j ON j.id=m.job_id
               WHERE m.id=? AND j.id=? AND (j.user_id=? OR j.worker_id=?)
               LIMIT 1""",
            (message_id, job_id, request.uid, request.uid),
        ).fetchone()
        if not message:
            return jsonify({"msg":"Bu xabar topilmadi yoki unga ruxsatingiz yo‘q"}),404
        sender_id, receiver_id, message_job_id = message
        if request.uid not in (sender_id, receiver_id):
            return jsonify({"msg":"Faqat chat ishtirokchilari xabarni shikoyat qila oladi"}),403
        target_user_id = sender_id if request.uid == receiver_id else receiver_id
        if reported_user_id != target_user_id:
            return jsonify({"msg":"Faqat shu xabarni yuborgan foydalanuvchi haqida shikoyat qilish mumkin"}),403
        job_status = db.q("SELECT status FROM jobs WHERE id=?", (message_job_id,)).fetchone()
        if not job_status:
            return jsonify({"msg":"Ish topilmadi"}),404
        now_time=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.q(
            "INSERT INTO reports(reporter_id,reported_user_id,job_id,message_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",
            (request.uid,reported_user_id,message_job_id,message_id,reason,details,now_time)
        ).close()
    else:
        if not job_id or not reported_user_id:
            return jsonify({"msg":"Ish va shikoyat qilinadigan foydalanuvchini ko‘rsating"}),400
        job = db.q(
            "SELECT user_id, worker_id, status FROM jobs WHERE id=?",
            (job_id,),
        ).fetchone()
        if not job:
            return jsonify({"msg":"Ish topilmadi"}),404
        owner_id, worker_id, job_status = job
        if not worker_id or request.uid not in (owner_id, worker_id):
            return jsonify({"msg":"Faqat ish egasi yoki ishchi bir-biridan shikoyat qila oladi"}),403
        if job_status not in ("active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"):
            return jsonify({"msg":"Bu ish bo‘yicha shikoyat qilish mumkin emas"}),400
        target_user_id = worker_id if request.uid == owner_id else owner_id
        if reported_user_id != target_user_id:
            return jsonify({"msg":"Faqat shu ishdagi boshqa ishtirokchi haqida shikoyat qilish mumkin"}),403
        now_time=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.q(
            "INSERT INTO reports(reporter_id,reported_user_id,job_id,message_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",
            (request.uid,reported_user_id,job_id,None,reason,details,now_time)
        ).close()

    for admin in db.q("SELECT id FROM users WHERE role='admin'").fetchall():
        create_notification(admin[0],"report","Yangi shikoyat",reason,"/admin")
    return jsonify({"msg":"Shikoyatingiz qabul qilindi."}),201


@app.route("/admin/report/<int:report_id>", methods=["PATCH"])
@admin_required
def update_report(report_id):
    status=(request.json or {}).get("status")
    if status not in ("open","reviewing","resolved","rejected"):
        return jsonify({"msg":"Report holati noto‘g‘ri"}),400

    report=db.q(
        "SELECT reporter_id, reported_user_id, job_id, message_id, status FROM reports WHERE id=?",
        (report_id,)
    ).fetchone()
    if not report:
        return jsonify({"msg":"Shikoyat topilmadi"}),404

    reporter_id, reported_user_id, job_id, message_id, old_status = report
    result=db.q("UPDATE reports SET status=? WHERE id=?",(status,report_id))
    if result.rowcount!=1:
        result.close()
        return jsonify({"msg":"Shikoyat topilmadi"}),404
    result.close()

    if status in ("resolved", "rejected") and old_status != status:
        if status == "resolved":
            if job_id and not message_id:
                refund_payment = app.config.get("FINJOB_REFUND_PAYMENT")
                if refund_payment:
                    refund_ok, refund_message, refund_data = refund_payment(job_id)
                    if not refund_ok and refund_message not in ("Faqat waiting holatidagi to‘lovni refund qilish mumkin",):
                        db.q("UPDATE reports SET status=? WHERE id=?", (old_status, report_id)).close()
                        return jsonify({"msg": refund_message}), 400
                db.q(
                    "UPDATE jobs SET status='blocked', finished_at=NULL, owner_finished=0, worker_finished=0 WHERE id=?",
                    (job_id,)
                ).close()

            create_notification(
                reporter_id,
                "report_resolved",
                "Shikoyat hal qilindi",
                "Siz yuborgan shikoyat admin tomonidan ko‘rib chiqildi va ish bloklandi.",
                "/jobs"
            )
            create_notification(
                reported_user_id,
                "report_resolved",
                "Shikoyat bo‘yicha qaror",
                "Siz qatnashgan ish bo‘yicha shikoyat admin tomonidan ko‘rib chiqildi va ish bloklandi.",
                "/jobs"
            )
        else:
            create_notification(
                reporter_id,
                "report_rejected",
                "Shikoyat rad etildi",
                "Siz yuborgan shikoyat admin tomonidan ko‘rib chiqildi va rad etildi.",
                "/jobs"
            )
            create_notification(
                reported_user_id,
                "report_rejected",
                "Shikoyat rad etildi",
                "Siz qatnashgan ish bo‘yicha berilgan shikoyat admin tomonidan rad etildi.",
                "/jobs"
            )

    admin_audit("report_status_update","report",report_id,f"status={status}")
    return jsonify({"msg":"Shikoyat holati yangilandi","status":status})


@app.route("/admin/user/<int:user_id>/blocks")
@admin_required
def admin_user_blocks(user_id):
    target=db.q("SELECT id,username,role FROM users WHERE id=?",(user_id,)).fetchone()
    if not target:
        return jsonify({"msg":"Foydalanuvchi topilmadi"}),404
    blocks=db.q(
        """SELECT b.id,b.user_id,b.block_type,b.reason,b.duration_minutes,b.created_at,b.expires_at,b.active,b.created_by,b.lifted_at,b.lifted_by,u.username
           FROM user_blocks b LEFT JOIN users u ON u.id=b.created_by
           WHERE b.user_id=? ORDER BY b.id DESC LIMIT 100""",(user_id,)
    ).fetchall()
    return jsonify({"user":{"id":target[0],"username":target[1],"role":target[2]},
        "blocks":[{**_block_payload(x[:11]),"created_by_username":x[11] or "—"} for x in blocks]})


@app.route("/admin/blocks")
@admin_required
def admin_blocks():
    search=str(request.args.get("q","")).strip()[:100]
    status=str(request.args.get("status","active")).strip().lower()
    where=[]
    params=[]
    if search:
        where.append("(u.username LIKE ? OR b.reason LIKE ? OR b.block_type LIKE ?)")
        like=f"%{search}%"; params += [like,like,like]
    if status=="active":
        where.append("(b.active=1 AND (b.expires_at IS NULL OR b.expires_at>?))")
        params.append(datetime.datetime.now(datetime.timezone.utc).isoformat())
    elif status=="lifted":
        where.append("b.active=0")
    clause=" WHERE "+" AND ".join(where) if where else ""
    items=db.q(
        f"""SELECT b.id,b.user_id,u.username,b.block_type,b.reason,b.created_at,b.expires_at,b.active,
                   a.username
            FROM user_blocks b
            JOIN users u ON u.id=b.user_id
            LEFT JOIN users a ON a.id=b.created_by
            {clause}
            ORDER BY b.id DESC LIMIT 150""",tuple(params)
    ).fetchall()
    return jsonify({"items":[
        {"id":x[0],"user_id":x[1],"username":x[2],"block_type":x[3],"block_label":BLOCK_TYPE_LABELS.get(x[3],x[3]),
         "reason":x[4],"created_at":x[5],"expires_at":x[6],"active":bool(x[7]),"admin_username":x[8] or "—"}
        for x in items
    ]})


@app.route("/admin/user/<int:user_id>/block", methods=["POST"])
@admin_required
def admin_create_block(user_id):
    data=request.json or {}
    block_type=str(data.get("block_type","")).strip().lower()
    reason=str(data.get("reason","")).strip()
    duration_raw=data.get("duration_minutes")
    if block_type not in BLOCK_TYPE_LABELS:
        return jsonify({"msg":"Block turi noto‘g‘ri"}),400
    if not reason or len(reason)>2000:
        return jsonify({"msg":"Block sababi 1–2000 belgidan iborat bo‘lishi kerak"}),400
    if user_id==int(request.uid):
        return jsonify({"msg":"O‘zingizni bloklay olmaysiz"}),400
    target=db.q("SELECT id,username,role FROM users WHERE id=?",(user_id,)).fetchone()
    if not target:
        return jsonify({"msg":"Foydalanuvchi topilmadi"}),404
    if target[2]=="admin":
        return jsonify({"msg":"Administrator hisobini bloklash mumkin emas"}),400
    duration=None
    if duration_raw not in (None,"","null"):
        try: duration=int(duration_raw)
        except (TypeError,ValueError): return jsonify({"msg":"Muddat noto‘g‘ri"}),400
        if duration<1 or duration>525600: return jsonify({"msg":"Muddat 1 daqiqadan 365 kungacha bo‘lishi kerak"}),400
    now=datetime.datetime.now(datetime.timezone.utc)
    expires=(now+datetime.timedelta(minutes=duration)).isoformat() if duration else None
    existing=_active_block_row(user_id,block_type)
    if existing:
        return jsonify({"msg":"Bu turdagi faol block allaqachon mavjud","block_id":existing[0]}),409
    result=db.q(
        """INSERT INTO user_blocks(user_id,block_type,reason,duration_minutes,created_at,expires_at,active,created_by)
           VALUES(?,?,?,?,?,?,1,?)""",
        (user_id,block_type,reason,duration,now.isoformat(),expires,request.uid)
    )
    block_id=result.lastrowid; result.close()
    if block_type == "full":
        db.q("UPDATE users SET is_blocked=1 WHERE id=?", (user_id,)).close()
    admin_audit("user_block_created","user",user_id,f"{block_type}: {reason}")
    deadline="muddatsiz" if not expires else expires
    create_notification(
        user_id,"account_moderation","Hisobingizga cheklov qo‘yildi",
        f"{BLOCK_TYPE_LABELS[block_type]} qo‘yildi. Sabab: {reason}. Muddati: {deadline}. Appeal yuborish uchun Appeals bo‘limiga kiring.",
        "/appeals"
    )
    return jsonify({"msg":"Block qo‘yildi","block_id":block_id,"expires_at":expires}),201


@app.route("/admin/block/<int:block_id>", methods=["PATCH"])
@admin_required
def admin_update_block(block_id):
    block=db.q("SELECT id,user_id,block_type,active FROM user_blocks WHERE id=?",(block_id,)).fetchone()
    if not block:
        return jsonify({"msg":"Block topilmadi"}),404
    action=str((request.json or {}).get("action","")).strip().lower()
    if action!="lift":
        return jsonify({"msg":"Faqat lift amali qo‘llab-quvvatlanadi"}),400
    if not block[3]:
        return jsonify({"msg":"Block allaqachon olib tashlangan"}),409
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE user_blocks SET active=0,lifted_at=?,lifted_by=? WHERE id=?",(now,request.uid,block_id)).close()
    if block[2] == "full" and not _active_block_row(block[1], "full"):
        db.q("UPDATE users SET is_blocked=0 WHERE id=?", (block[1],)).close()
    admin_audit("user_block_lifted","user",block[1],f"block={block_id}:{block[2]}")
    create_notification(block[1],"account_moderation","Cheklov olib tashlandi",
                        f"{BLOCK_TYPE_LABELS.get(block[2],block[2])} administrator tomonidan olib tashlandi.","/appeals")
    return jsonify({"msg":"Block olib tashlandi"})


@app.route("/appeals")
@auth
def get_appeals():
    blocks=_active_block_row(request.uid)
    appeals=db.q(
        """SELECT a.id,a.block_id,a.user_id,a.appeal_text,a.status,a.admin_response,a.created_at,a.reviewed_at,a.reviewed_by,
                  b.block_type,b.reason,b.created_at,b.expires_at,u.username
           FROM appeals a JOIN user_blocks b ON b.id=a.block_id
           LEFT JOIN users u ON u.id=a.reviewed_by
           WHERE a.user_id=? ORDER BY a.id DESC LIMIT 100""",(request.uid,)
    ).fetchall()
    return jsonify({
        "active_blocks":[_block_payload(x) for x in blocks],
        "appeals":[{"id":x[0],"block_id":x[1],"user_id":x[2],"appeal_text":x[3],"status":x[4],"admin_response":x[5] or "",
                    "created_at":x[6],"reviewed_at":x[7],"reviewed_by_username":x[8] or "—",
                    "block_type":x[9],"block_label":BLOCK_TYPE_LABELS.get(x[9],x[9]),"block_reason":x[10],
                    "block_created_at":x[11],"block_expires_at":x[12]}
                   for x in appeals]
    })


@app.route("/appeals", methods=["POST"])
@auth
def create_appeal():
    data=request.json or {}
    try: block_id=int(data.get("block_id"))
    except (TypeError,ValueError): return jsonify({"msg":"Block ID noto‘g‘ri"}),400
    appeal_text=str(data.get("appeal_text","")).strip()
    if len(appeal_text)<10 or len(appeal_text)>4000:
        return jsonify({"msg":"Appeal matni 10–4000 belgidan iborat bo‘lishi kerak"}),400
    block=db.q("SELECT id,user_id,block_type,active,expires_at FROM user_blocks WHERE id=?",(block_id,)).fetchone()
    if not block or block[1]!=request.uid:
        return jsonify({"msg":"Block topilmadi"}),404
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    if not block[3] or (block[4] and block[4]<=now):
        return jsonify({"msg":"Bu block endi faol emas"}),409
    existing=db.q("SELECT id FROM appeals WHERE block_id=? AND status IN ('open','reviewing') LIMIT 1",(block_id,)).fetchone()
    if existing:
        return jsonify({"msg":"Bu block uchun appeal allaqachon ko‘rib chiqilmoqda"}),409
    result=db.q(
        "INSERT INTO appeals(block_id,user_id,appeal_text,status,created_at) VALUES(?,?,?,?,?)",
        (block_id,request.uid,appeal_text,"open",now)
    )
    appeal_id=result.lastrowid; result.close()
    admin_audit("appeal_created","user",request.uid,f"block={block_id}")
    for admin in db.q("SELECT id FROM users WHERE role='admin'").fetchall():
        create_notification(admin[0],"appeal","Yangi appeal",f"Foydalanuvchidan yangi appeal: block #{block_id}.","/admin")
    return jsonify({"msg":"Appeal yuborildi","appeal_id":appeal_id}),201


@app.route("/admin/appeals")
@admin_required
def admin_appeals():
    status=str(request.args.get("status","all")).strip().lower()
    search=str(request.args.get("q","")).strip()[:100]
    where=[]; params=[]
    if status!="all":
        if status not in ("open","reviewing","approved","rejected"): return jsonify({"msg":"Appeal status noto‘g‘ri"}),400
        where.append("a.status=?"); params.append(status)
    if search:
        like=f"%{search}%"
        where.append("(u.username LIKE ? OR a.appeal_text LIKE ? OR b.reason LIKE ? OR b.block_type LIKE ?)")
        params += [like,like,like,like]
    clause=" WHERE "+" AND ".join(where) if where else ""
    items=db.q(
        f"""SELECT a.id,a.block_id,a.user_id,u.username,a.appeal_text,a.status,a.admin_response,
                   a.created_at,a.reviewed_at,b.block_type,b.reason,b.duration_minutes,b.expires_at,
                   reviewer.username
            FROM appeals a
            JOIN users u ON u.id=a.user_id
            JOIN user_blocks b ON b.id=a.block_id
            LEFT JOIN users reviewer ON reviewer.id=a.reviewed_by
            {clause} ORDER BY a.id DESC LIMIT 200""",tuple(params)
    ).fetchall()
    return jsonify({"items":[
        {"id":x[0],"block_id":x[1],"user_id":x[2],"username":x[3],"appeal_text":x[4],"status":x[5],
         "admin_response":x[6] or "","created_at":x[7],"reviewed_at":x[8],"block_type":x[9],
         "block_label":BLOCK_TYPE_LABELS.get(x[9],x[9]),"block_reason":x[10],"duration_minutes":x[11],
         "expires_at":x[12],"reviewer_username":x[13] or "—"}
        for x in items
    ]})


@app.route("/admin/appeal/<int:appeal_id>", methods=["PATCH"])
@admin_required
def admin_review_appeal(appeal_id):
    data=request.json or {}
    status=str(data.get("status","")).strip().lower()
    response=str(data.get("admin_response","")).strip()
    if status not in ("reviewing","approved","rejected"): return jsonify({"msg":"Appeal status noto‘g‘ri"}),400
    if len(response)>3000: return jsonify({"msg":"Admin javobi 3000 belgidan oshmasligi kerak"}),400
    row=db.q("SELECT id,user_id,block_id,status FROM appeals WHERE id=?",(appeal_id,)).fetchone()
    if not row: return jsonify({"msg":"Appeal topilmadi"}),404
    if row[3] in ("approved","rejected") and status!=row[3]: return jsonify({"msg":"Yakunlangan appealni qayta o‘zgartirib bo‘lmaydi"}),409
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE appeals SET status=?,admin_response=?,reviewed_at=?,reviewed_by=? WHERE id=?",
         (status,response if status!="reviewing" else "",now,request.uid,appeal_id)).close()
    if status=="approved":
        db.q("UPDATE user_blocks SET active=0,lifted_at=?,lifted_by=? WHERE id=?",(now,request.uid,row[2])).close()
        block_row = db.q("SELECT user_id,block_type FROM user_blocks WHERE id=?", (row[2],)).fetchone()
        if block_row and block_row[1] == "full" and not _active_block_row(block_row[0], "full"):
            db.q("UPDATE users SET is_blocked=0 WHERE id=?", (block_row[0],)).close()
        message="Appealingiz tasdiqlandi va ushbu cheklov olib tashlandi."
    elif status=="rejected":
        message="Appealingiz rad etildi."
    else:
        message="Appealingiz administrator tomonidan ko‘rib chiqilmoqda."
    admin_audit("appeal_reviewed","appeal",appeal_id,f"status={status}; {response}")
    create_notification(row[1],"appeal","Appeal bo‘yicha qaror",
                        message+(f" Admin izohi: {response}" if response else "" ),"/appeals")
    return jsonify({"msg":"Appeal yangilandi","status":status})
