// Who may report whom on a job. Mirrors POST /report in backend/routes_moderation.py:
// only the job owner and the assigned worker can report each other, and only while the
// job is in one of these states.
export const REPORTABLE_STATUSES = ["active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"]

export const REPORT_REASONS = [
    "Firibgarlik yoki aldov",
    "Noto‘g‘ri yoki yolg‘on e’lon",
    "Haqorat yoki nomaqbul xatti-harakat",
    "Spam",
    "Boshqa"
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
    return target?.role === "worker" ? "Bajaruvchi haqida shikoyat" : "Ish egasi haqida shikoyat"
}
