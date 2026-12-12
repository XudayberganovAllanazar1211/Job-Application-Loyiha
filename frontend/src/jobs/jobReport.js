// Who may report whom on a job. Mirrors POST /report in backend/routes_moderation.py:
// only the job owner and the assigned worker can report each other, and only while the
// job is in one of these states.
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

// The other participant of the job, or null when the user cannot report anyone on it.
export function reportTarget(job, userId) {
    if (!job || userId == null || userId === "") return null
    if (job.worker_id == null || job.user_id == null) return null
    const status = String(job.status || "").toLowerCase()
    if (!REPORTABLE_STATUSES.includes(status)) return null
    const me = String(userId)
    if (String(job.user_id) === me) return { userId: Number(job.worker_id), role: "worker" }
    if (String(job.worker_id) === me) return { userId: Number(job.user_id), role: "owner" }
    return null
}

export function canReportJob(job, userId) {
    return reportTarget(job, userId) !== null
}

export function reportTitle(target) {
    return t(target?.role === "worker" ? "jobs.report.aboutWorker" : "jobs.report.aboutClient")
}
