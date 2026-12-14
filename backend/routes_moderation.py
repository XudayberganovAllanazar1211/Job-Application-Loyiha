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
    block_type_label,
    notify,
    render_notification,
)
from i18n import tr
from reminders import maybe_run_deadline_sweep

@app.route("/notifications")
@auth
def get_notifications():
    maybe_run_deadline_sweep()
    columns = ["id", "type", "title", "message", "link", "is_read", "created_at", "i18n_key", "i18n_params"]
    items = db.q(
        f"""SELECT {",".join(columns)}
           FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50""",
        (request.uid,),
    ).fetchall()
    unread = db.q("SELECT COUNT(*) FROM notifications WHERE user_id=? AND is_read=0", (request.uid,)).fetchone()[0]
    return jsonify({"items": [render_notification(dict(zip(columns, item))) for item in items], "unread": unread})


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
        return jsonify({"msg": tr("moderation.notification_not_found")}), 404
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
        return jsonify({"msg":tr("moderation.report.invalid_id")}),400
    if not reason or len(reason)>120:
        return jsonify({"msg":tr("moderation.report.reason_required")}),400
    if len(details)>2000:
        return jsonify({"msg":tr("moderation.report.details_too_long")}),400
    if reported_user_id == request.uid:
        return jsonify({"msg":tr("moderation.report.self")}),400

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
            return jsonify({"msg":tr("moderation.report.message_not_found")}),404
        sender_id, receiver_id, message_job_id = message
        if request.uid not in (sender_id, receiver_id):
            return jsonify({"msg":tr("moderation.report.chat_members_only")}),403
        target_user_id = sender_id if request.uid == receiver_id else receiver_id
        if reported_user_id != target_user_id:
            return jsonify({"msg":tr("moderation.report.only_sender")}),403
        job_status = db.q("SELECT status FROM jobs WHERE id=?", (message_job_id,)).fetchone()
        if not job_status:
            return jsonify({"msg":tr("moderation.job_not_found")}),404
        now_time=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.q(
            "INSERT INTO reports(reporter_id,reported_user_id,job_id,message_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",
            (request.uid,reported_user_id,message_job_id,message_id,reason,details,now_time)
        ).close()
    else:
        if not job_id or not reported_user_id:
            return jsonify({"msg":tr("moderation.report.target_required")}),400
        job = db.q(
            "SELECT user_id, worker_id, status FROM jobs WHERE id=?",
            (job_id,),
        ).fetchone()
        if not job:
            return jsonify({"msg":tr("moderation.job_not_found")}),404
        owner_id, worker_id, job_status = job
        if request.uid not in (owner_id, worker_id):
            # Anyone signed in may flag an open posting (scam, prohibited work, spam). The report
            # is about the person who posted it; one open report per person and job is enough.
            if job_status != "active":
                return jsonify({"msg":tr("moderation.report.participants_only")}),403
            if reported_user_id != owner_id:
                return jsonify({"msg":tr("moderation.report.only_poster")}),403
            duplicate = db.q(
                """SELECT 1 FROM reports WHERE reporter_id=? AND job_id=? AND message_id IS NULL
                   AND COALESCE(status,'open') IN ('open','reviewing') LIMIT 1""",
                (request.uid, job_id),
            ).fetchone()
            if duplicate:
                return jsonify({"msg":tr("moderation.report.already_reported")}),409
            now_time=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            db.q(
                "INSERT INTO reports(reporter_id,reported_user_id,job_id,message_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",
                (request.uid,reported_user_id,job_id,None,reason,details,now_time)
            ).close()
            for admin in db.q("SELECT id FROM users WHERE role='admin'").fetchall():
                notify(admin[0],"report","moderation.notify.new_report","/admin",reason=reason)
            return jsonify({"msg":tr("moderation.report.created")}),201
        if not worker_id:
            return jsonify({"msg":tr("moderation.report.participants_only")}),403
        if job_status not in ("active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"):
            return jsonify({"msg":tr("moderation.report.not_allowed")}),400
        target_user_id = worker_id if request.uid == owner_id else owner_id
        if reported_user_id != target_user_id:
            return jsonify({"msg":tr("moderation.report.only_other_participant")}),403
        now_time=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.q(
            "INSERT INTO reports(reporter_id,reported_user_id,job_id,message_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",
            (request.uid,reported_user_id,job_id,None,reason,details,now_time)
        ).close()

    for admin in db.q("SELECT id FROM users WHERE role='admin'").fetchall():
        notify(admin[0],"report","moderation.notify.new_report","/admin",reason=reason)
    return jsonify({"msg":tr("moderation.report.created")}),201


@app.route("/admin/report/<int:report_id>", methods=["PATCH"])
@admin_required
def update_report(report_id):
    status=(request.json or {}).get("status")
    if status not in ("open","reviewing","resolved","rejected"):
        return jsonify({"msg":tr("moderation.report.invalid_status")}),400

    report=db.q(
        "SELECT reporter_id, reported_user_id, job_id, message_id, status FROM reports WHERE id=?",
        (report_id,)
    ).fetchone()
    if not report:
        return jsonify({"msg":tr("moderation.report.not_found")}),404

    reporter_id, reported_user_id, job_id, message_id, old_status = report
    result=db.q("UPDATE reports SET status=? WHERE id=?",(status,report_id))
    if result.rowcount!=1:
        result.close()
        return jsonify({"msg":tr("moderation.report.not_found")}),404
    result.close()

    if status in ("resolved", "rejected") and old_status != status:
        if status == "resolved":
            if job_id and not message_id:
                refund_payment = app.config.get("FINJOB_REFUND_PAYMENT")
                if refund_payment:
                    refund_ok, refund_message, refund_data = refund_payment(job_id)
                    # A job without a held payment is still blocked; refund_payment marks that case with a code.
                    if not refund_ok and (refund_data or {}).get("code") != "not_held":
                        db.q("UPDATE reports SET status=? WHERE id=?", (old_status, report_id)).close()
                        return jsonify({"msg": refund_message}), 400
                db.q(
                    "UPDATE jobs SET status='blocked', finished_at=NULL, owner_finished=0, worker_finished=0 WHERE id=?",
                    (job_id,)
                ).close()

            notify(
                reporter_id,
                "report_resolved",
                "moderation.notify.report_resolved_reporter",
                "/jobs"
            )
            notify(
                reported_user_id,
                "report_resolved",
                "moderation.notify.report_resolved_reported",
                "/jobs"
            )
        else:
            notify(
                reporter_id,
                "report_rejected",
                "moderation.notify.report_rejected_reporter",
                "/jobs"
            )
            notify(
                reported_user_id,
                "report_rejected",
                "moderation.notify.report_rejected_reported",
                "/jobs"
            )

    admin_audit("report_status_update","report",report_id,f"status={status}")
    return jsonify({"msg":tr("moderation.report.status_updated"),"status":status})


@app.route("/admin/user/<int:user_id>/blocks")
@admin_required
def admin_user_blocks(user_id):
    target=db.q("SELECT id,username,role FROM users WHERE id=?",(user_id,)).fetchone()
    if not target:
        return jsonify({"msg":tr("moderation.user_not_found")}),404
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
        {"id":x[0],"user_id":x[1],"username":x[2],"block_type":x[3],"block_label":block_type_label(x[3]),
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
        return jsonify({"msg":tr("moderation.block.invalid_type")}),400
    if not reason or len(reason)>2000:
        return jsonify({"msg":tr("moderation.block.reason_required")}),400
    if user_id==int(request.uid):
        return jsonify({"msg":tr("moderation.block.self")}),400
    target=db.q("SELECT id,username,role FROM users WHERE id=?",(user_id,)).fetchone()
    if not target:
        return jsonify({"msg":tr("moderation.user_not_found")}),404
    if target[2]=="admin":
        return jsonify({"msg":tr("moderation.block.admin_target")}),400
    duration=None
    if duration_raw not in (None,"","null"):
        try: duration=int(duration_raw)
        except (TypeError,ValueError): return jsonify({"msg":tr("moderation.block.invalid_duration")}),400
        if duration<1 or duration>525600: return jsonify({"msg":tr("moderation.block.duration_range")}),400
    now=datetime.datetime.now(datetime.timezone.utc)
    expires=(now+datetime.timedelta(minutes=duration)).isoformat() if duration else None
    existing=_active_block_row(user_id,block_type)
    if existing:
        return jsonify({"msg":tr("moderation.block.already_active"),"block_id":existing[0]}),409
    result=db.q(
        """INSERT INTO user_blocks(user_id,block_type,reason,duration_minutes,created_at,expires_at,active,created_by)
           VALUES(?,?,?,?,?,?,1,?)""",
        (user_id,block_type,reason,duration,now.isoformat(),expires,request.uid)
    )
    block_id=result.lastrowid; result.close()
    if block_type == "full":
        db.q("UPDATE users SET is_blocked=1 WHERE id=?", (user_id,)).close()
    admin_audit("user_block_created","user",user_id,f"{block_type}: {reason}")
    if expires:
        notify(user_id,"account_moderation",f"moderation.notify.block_added.{block_type}","/appeals",
               reason=reason,until=expires[:16].replace("T"," ")+" UTC")
    else:
        notify(user_id,"account_moderation",f"moderation.notify.block_added_permanent.{block_type}","/appeals",reason=reason)
    return jsonify({"msg":tr("moderation.block.created"),"block_id":block_id,"expires_at":expires}),201


@app.route("/admin/block/<int:block_id>", methods=["PATCH"])
@admin_required
def admin_update_block(block_id):
    block=db.q("SELECT id,user_id,block_type,active FROM user_blocks WHERE id=?",(block_id,)).fetchone()
    if not block:
        return jsonify({"msg":tr("moderation.block.not_found")}),404
    action=str((request.json or {}).get("action","")).strip().lower()
    if action!="lift":
        return jsonify({"msg":tr("moderation.block.only_lift")}),400
    if not block[3]:
        return jsonify({"msg":tr("moderation.block.already_lifted")}),409
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE user_blocks SET active=0,lifted_at=?,lifted_by=? WHERE id=?",(now,request.uid,block_id)).close()
    if block[2] == "full" and not _active_block_row(block[1], "full"):
        db.q("UPDATE users SET is_blocked=0 WHERE id=?", (block[1],)).close()
    admin_audit("user_block_lifted","user",block[1],f"block={block_id}:{block[2]}")
    if block[2] in BLOCK_TYPE_LABELS:
        notify(block[1],"account_moderation",f"moderation.notify.block_lifted.{block[2]}","/appeals")
    return jsonify({"msg":tr("moderation.block.lifted")})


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
                    "block_type":x[9],"block_label":block_type_label(x[9]),"block_reason":x[10],
                    "block_created_at":x[11],"block_expires_at":x[12]}
                   for x in appeals]
    })


@app.route("/appeals", methods=["POST"])
@auth
def create_appeal():
    data=request.json or {}
    try: block_id=int(data.get("block_id"))
    except (TypeError,ValueError): return jsonify({"msg":tr("moderation.appeal.invalid_block")}),400
    appeal_text=str(data.get("appeal_text","")).strip()
    if len(appeal_text)<10 or len(appeal_text)>4000:
        return jsonify({"msg":tr("moderation.appeal.text_length")}),400
    block=db.q("SELECT id,user_id,block_type,active,expires_at FROM user_blocks WHERE id=?",(block_id,)).fetchone()
    if not block or block[1]!=request.uid:
        return jsonify({"msg":tr("moderation.block.not_found")}),404
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    if not block[3] or (block[4] and block[4]<=now):
        return jsonify({"msg":tr("moderation.appeal.block_inactive")}),409
    existing=db.q("SELECT id FROM appeals WHERE block_id=? AND status IN ('open','reviewing') LIMIT 1",(block_id,)).fetchone()
    if existing:
        return jsonify({"msg":tr("moderation.appeal.already_open")}),409
    result=db.q(
        "INSERT INTO appeals(block_id,user_id,appeal_text,status,created_at) VALUES(?,?,?,?,?)",
        (block_id,request.uid,appeal_text,"open",now)
    )
    appeal_id=result.lastrowid; result.close()
    admin_audit("appeal_created","user",request.uid,f"block={block_id}")
    for admin in db.q("SELECT id FROM users WHERE role='admin'").fetchall():
        notify(admin[0],"appeal","moderation.notify.new_appeal","/admin",block_id=block_id)
    return jsonify({"msg":tr("moderation.appeal.created"),"appeal_id":appeal_id}),201


@app.route("/admin/appeals")
@admin_required
def admin_appeals():
    status=str(request.args.get("status","all")).strip().lower()
    search=str(request.args.get("q","")).strip()[:100]
    where=[]; params=[]
    if status!="all":
        if status not in ("open","reviewing","approved","rejected"): return jsonify({"msg":tr("moderation.appeal.invalid_status")}),400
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
         "block_label":block_type_label(x[9]),"block_reason":x[10],"duration_minutes":x[11],
         "expires_at":x[12],"reviewer_username":x[13] or "—"}
        for x in items
    ]})


@app.route("/admin/appeal/<int:appeal_id>", methods=["PATCH"])
@admin_required
def admin_review_appeal(appeal_id):
    data=request.json or {}
    status=str(data.get("status","")).strip().lower()
    response=str(data.get("admin_response","")).strip()
    if status not in ("reviewing","approved","rejected"): return jsonify({"msg":tr("moderation.appeal.invalid_status")}),400
    if len(response)>3000: return jsonify({"msg":tr("moderation.appeal.response_too_long")}),400
    row=db.q("SELECT id,user_id,block_id,status FROM appeals WHERE id=?",(appeal_id,)).fetchone()
    if not row: return jsonify({"msg":tr("moderation.appeal.not_found")}),404
    if row[3] in ("approved","rejected") and status!=row[3]: return jsonify({"msg":tr("moderation.appeal.already_decided")}),409
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    db.q("UPDATE appeals SET status=?,admin_response=?,reviewed_at=?,reviewed_by=? WHERE id=?",
         (status,response if status!="reviewing" else "",now,request.uid,appeal_id)).close()
    if status=="approved":
        db.q("UPDATE user_blocks SET active=0,lifted_at=?,lifted_by=? WHERE id=?",(now,request.uid,row[2])).close()
        block_row = db.q("SELECT user_id,block_type FROM user_blocks WHERE id=?", (row[2],)).fetchone()
        if block_row and block_row[1] == "full" and not _active_block_row(block_row[0], "full"):
            db.q("UPDATE users SET is_blocked=0 WHERE id=?", (block_row[0],)).close()
    admin_audit("appeal_reviewed","appeal",appeal_id,f"status={status}; {response}")
    if response:
        notify(row[1],"appeal",f"moderation.notify.appeal_{status}_note","/appeals",response=response)
    else:
        notify(row[1],"appeal",f"moderation.notify.appeal_{status}","/appeals")
    return jsonify({"msg":tr("moderation.appeal.updated"),"status":status})
