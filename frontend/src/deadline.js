// Job deadlines are stored as plain dates (YYYY-MM-DD) and compared in the
// viewer's local calendar, the same way the backend compares them to "today".
import { t } from "./i18n/index.js"

export const MAX_DEADLINE_DAYS = 730

function startOfLocalDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function toIsoDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${date.getFullYear()}-${month}-${day}`
}

export function todayIso() {
    return toIsoDate(new Date())
}

export function maxDeadlineIso() {
    const date = new Date()
    date.setDate(date.getDate() + MAX_DEADLINE_DAYS)
    return toIsoDate(date)
}

// Whole days from today until the deadline: 0 = today, negative = passed, null = no deadline.
export function daysUntil(deadline) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(deadline || ""))
    if (!match) return null
    const due = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    const today = startOfLocalDay(new Date())
    return Math.round((due - today) / 86400000)
}

export function deadlineStatus(deadline) {
    const days = daysUntil(deadline)
    if (days === null) return null
    if (days < 0) return { tone: "expired", label: t("jobs.deadline.expired"), days }
    if (days === 0) return { tone: "urgent", label: t("jobs.deadline.today"), days }
    if (days <= 3) return { tone: "urgent", label: t("jobs.deadline.daysLeft", { count: days }), days }
    return { tone: "normal", label: t("jobs.deadline.daysLeft", { count: days }), days }
}
