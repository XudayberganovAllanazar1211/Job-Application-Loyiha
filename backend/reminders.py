"""Deadline reminders and expiry notices.

There is no task scheduler, so `run_deadline_sweep` is called opportunistically
(throttled) from busy endpoints, and by a background thread when the server is
started with `python main.py`. Every notice is recorded on the job together
with the deadline it was sent for, so it is sent once per deadline no matter
how often or how concurrently the sweep runs.
"""

import datetime
import threading
import time

from database import db
from core import app, job_link, notify

SWEEP_INTERVAL_SECONDS = 600
_sweep_lock = threading.Lock()
_last_sweep = 0.0


def _claim(job_id, column, deadline):
    """Atomically mark a notice as sent; returns True only for the first caller."""
    result = db.q(
        f"UPDATE jobs SET {column}=? WHERE id=? AND status='active' AND deadline=? "
        f"AND ({column} IS NULL OR {column}!=?)",
        (deadline, job_id, deadline, deadline),
    )
    claimed = result.rowcount == 1
    result.close()
    return claimed


def _pending_bidders(job_id):
    return [
        row[0]
        for row in db.q(
            "SELECT worker_id FROM job_proposals WHERE job_id=? AND status='pending'",
            (job_id,),
        ).fetchall()
    ]


def run_deadline_sweep(today=None):
    """Send due reminders and expiry notices. Returns (reminders_sent, expiries_sent)."""
    today = today or datetime.date.today()
    today_iso = today.isoformat()
    tomorrow_iso = (today + datetime.timedelta(days=1)).isoformat()
    reminders = expiries = 0

    # 1. The deadline is today or tomorrow: remind the owner, mentioning waiting proposals.
    due_soon = db.q(
        """SELECT id, user_id, title, deadline FROM jobs
           WHERE status='active' AND worker_id IS NULL AND deadline IS NOT NULL AND deadline!=''
             AND deadline>=? AND deadline<=?
             AND (deadline_reminder_for IS NULL OR deadline_reminder_for!=deadline)""",
        (today_iso, tomorrow_iso),
    ).fetchall()
    for job_id, owner_id, title, deadline in due_soon:
        if not _claim(job_id, "deadline_reminder_for", deadline):
            continue
        when = "today" if deadline == today_iso else "tomorrow"
        waiting = len(_pending_bidders(job_id))
        if waiting:
            notify(
                owner_id,
                "deadline_reminder",
                f"reminders.notify.due_{when}_offers",
                job_link(job_id),
                title=title, deadline=deadline, count=waiting,
            )
        else:
            notify(
                owner_id,
                "deadline_reminder",
                f"reminders.notify.due_{when}",
                job_link(job_id),
                title=title, deadline=deadline,
            )
        reminders += 1

    # 2. The deadline has passed: tell the owner (job is hidden now) and every waiting bidder.
    expired = db.q(
        """SELECT id, user_id, title, deadline FROM jobs
           WHERE status='active' AND worker_id IS NULL AND deadline IS NOT NULL AND deadline!=''
             AND deadline<?
             AND (deadline_expired_notice_for IS NULL OR deadline_expired_notice_for!=deadline)""",
        (today_iso,),
    ).fetchall()
    for job_id, owner_id, title, deadline in expired:
        if not _claim(job_id, "deadline_expired_notice_for", deadline):
            continue
        bidders = _pending_bidders(job_id)
        if bidders:
            notify(
                owner_id,
                "deadline_expired",
                "reminders.notify.expired_owner_offers",
                job_link(job_id),
                title=title, deadline=deadline, count=len(bidders),
            )
        else:
            notify(
                owner_id,
                "deadline_expired",
                "reminders.notify.expired_owner",
                job_link(job_id),
                title=title, deadline=deadline,
            )
        for bidder_id in bidders:
            notify(
                bidder_id,
                "deadline_expired",
                "reminders.notify.expired_bidder",
                job_link(job_id),
                title=title,
            )
        expiries += 1

    return reminders, expiries


def maybe_run_deadline_sweep():
    """Run the sweep at most once per SWEEP_INTERVAL_SECONDS; never raises."""
    global _last_sweep
    now = time.monotonic()
    if now - _last_sweep < SWEEP_INTERVAL_SECONDS:
        return
    if not _sweep_lock.acquire(blocking=False):
        return
    try:
        if now - _last_sweep < SWEEP_INTERVAL_SECONDS:
            return
        _last_sweep = now
        run_deadline_sweep()
    except Exception:  # a reminder problem must never break the request that triggered it
        app.logger.exception("Deadline sweep failed")
    finally:
        _sweep_lock.release()


def start_reminder_thread(interval_seconds=SWEEP_INTERVAL_SECONDS):
    """Background sweep for long-running servers (started from main.py)."""
    def loop():
        while True:
            try:
                run_deadline_sweep()
            except Exception:
                app.logger.exception("Deadline sweep failed")
            time.sleep(interval_seconds)

    thread = threading.Thread(target=loop, name="deadline-reminders", daemon=True)
    thread.start()
    return thread
