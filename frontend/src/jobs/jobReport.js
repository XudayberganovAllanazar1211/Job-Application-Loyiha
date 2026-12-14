// Who may report whom on a job. Mirrors POST /report in backend/routes_moderation.py:
// the job owner and the assigned worker can report each other while the job is in one of
// these states, and any other signed-in member can report the poster of an open job.
import { t } from "../i18n/index.js"

export const REPORTABLE_STATUSES = ["active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"]

// `value` is what the server stores and the administrators read, so it stays the same
// Uzbek wording in every interface language; `labelKey` is what the reporter sees.
export const REPORT_REASONS = [
    { value: "Firibgarlik yoki aldov", labelKey: "jobs.report.reason.fraud" },
    { value: "Noto‘g‘ri yoki yolg‘on e’lon", labelKey: "jobs.report.reason.fake" },
    { value: "Haqorat yoki nomaqbul xatti-harakat", labelKey: "jobs.report.reason.abuse" },
    { value: "Spam", labelKey: "jobs.report.reason.spam" },
    { value: "Boshqa", labelKey: "jobs.report.reason.other" }
]

// Whom the user can report on this job, or null when they cannot report anyone on it.
export function reportTarget(job, userId) {
    if (!job || userId == null || userId === "") return null
    if (job.user_id == null) return null
    const status = String(job.status || "").toLowerCase()
    if (!REPORTABLE_STATUSES.includes(status)) return null
    const me = String(userId)
    const isOwner = String(job.user_id) === me
    const isWorker = job.worker_id != null && String(job.worker_id) === me
    // Someone who is not on the job may flag an open posting (scam, spam, prohibited work).
    if (!isOwner && !isWorker) {
        return status === "active" ? { userId: Number(job.user_id), role: "posting" } : null
    }
    if (job.worker_id == null) return null
    if (isOwner) return { userId: Number(job.worker_id), role: "worker" }
    return { userId: Number(job.user_id), role: "owner" }
}

export function canReportJob(job, userId) {
    return reportTarget(job, userId) !== null
}

export function reportTitle(target) {
    if (target?.role === "posting") return t("jobs.report.aboutPosting")
    return t(target?.role === "worker" ? "jobs.report.aboutWorker" : "jobs.report.aboutClient")
}
