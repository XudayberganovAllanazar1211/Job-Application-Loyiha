// Pure formatting helpers for job cards, details and the create form.
// Texts follow the interface language; Uzbek keeps its own hand-written formatting.
import { getLanguage, getLocale, t } from "../i18n/index.js"

// Translation keys of the job statuses (the status itself stays a machine value).
export const JOB_STATUS_KEYS = {
    active: "jobs.status.active",
    payment_pending: "jobs.status.payment_pending",
    accepted: "jobs.status.accepted",
    pending_finish: "jobs.status.pending_finish",
    finished: "jobs.status.finished",
    cancelled: "jobs.status.cancelled",
    expired: "jobs.status.expired",
    blocked: "jobs.status.blocked"
}

export function statusLabel(status) {
    const key = String(status || "").trim().toLowerCase()
    return JOB_STATUS_KEYS[key] ? t(JOB_STATUS_KEYS[key]) : key
}

// "1 500 000" in Uzbek (space-grouped, no decimals unless needed); Intl for Russian and English.
export function formatPrice(value) {
    const number = Number(value)
    if (value === "" || value == null || !Number.isFinite(number)) return ""
    const rounded = Math.round(number * 100) / 100
    if (getLanguage() !== "uz") return new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 }).format(rounded)
    const [whole, fraction] = rounded.toString().split(".")
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")
    return fraction ? `${grouped},${fraction}` : grouped
}

// "1 000 so‘m" / "1 000 сум" / "1,000 UZS"; no price means the price is negotiable.
export function formatMoney(value, currency = "UZS") {
    const amount = formatPrice(value)
    if (!amount) return t("jobs.money.negotiable")
    return currency === "UZS" ? t("jobs.money.uzs", { amount }) : `${amount} ${currency}`
}

function parseDate(value) {
    if (!value) return null
    const date = new Date(String(value).replace(" ", "T"))
    return Number.isNaN(date.getTime()) ? null : date
}

// "3 kun oldin" / "3 дня назад" / "3 days ago".
export function formatTimeAgo(value, now = Date.now()) {
    const created = parseDate(value)
    if (!created) return t("jobs.time.unknown")
    const seconds = Math.max(0, Math.floor((now - created.getTime()) / 1000))
    if (seconds < 60) return t("jobs.time.justNow")
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return t("jobs.time.minutesAgo", { count: minutes })
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return t("jobs.time.hoursAgo", { count: hours })
    const days = Math.floor(hours / 24)
    if (days < 7) return t("jobs.time.daysAgo", { count: days })
    if (days < 30) return t("jobs.time.weeksAgo", { count: Math.floor(days / 7) })
    if (days < 365) return t("jobs.time.monthsAgo", { count: Math.floor(days / 30) })
    return t("jobs.time.yearsAgo", { count: Math.floor(days / 365) })
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]

// "5-mart, 2026" in Uzbek, "5 марта 2026 г." / "March 5, 2026" otherwise; for dates and datetimes.
export function formatDate(value) {
    const date = parseDate(value)
    if (!date) return "—"
    if (getLanguage() !== "uz") {
        return new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "long", year: "numeric" }).format(date)
    }
    return `${date.getDate()}-${MONTHS[date.getMonth()]}, ${date.getFullYear()}`
}

export function personName(first, last, username) {
    return `${first || ""} ${last || ""}`.trim() || username || t("jobs.person.unknown")
}

// Service names of a job as a list ("Santexnika, Elektr" -> ["Santexnika", "Elektr"]).
export function jobServices(job, serviceMap = {}) {
    return String(job?.service_name || serviceMap[String(job?.service_id)] || "")
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
}

// Jobs that share at least one service with the given job (excluding it), newest first.
export function similarJobs(job, jobs, serviceMap = {}, limit = 3) {
    if (!job) return []
    const services = new Set(jobServices(job, serviceMap).map((name) => name.toLowerCase()))
    if (!services.size) return []
    return jobs
        .filter((other) => Number(other.id) !== Number(job.id) && String(other.status || "").toLowerCase() === "active")
        .filter((other) => jobServices(other, serviceMap).some((name) => services.has(name.toLowerCase())))
        .sort((a, b) => (parseDate(b.created_at)?.getTime() || 0) - (parseDate(a.created_at)?.getTime() || 0))
        .slice(0, limit)
}

// Which pending proposal is cheapest / best rated (only marked when there is a real choice).
export function proposalHighlights(proposals) {
    const pending = (proposals || []).filter((item) => item.status === "pending")
    if (pending.length < 2) return {}
    const cheapest = pending.reduce((best, item) => (Number(item.price) < Number(best.price) ? item : best))
    const rated = pending.filter((item) => Number(item.average_rating) > 0)
    const topRated = rated.length
        ? rated.reduce((best, item) => (Number(item.average_rating) > Number(best.average_rating) ? item : best))
        : null
    return { cheapestId: cheapest.id, topRatedId: topRated?.id ?? null }
}

// Checklist for the create form: each item says whether that part is done.
export function jobFormChecklist({ services = 0, title = "", description = "", price = "", location = "", images = 0 }) {
    const priceNumber = Number(price)
    return [
        { key: "service", label: t("jobs.checklist.service"), done: services > 0, required: true },
        { key: "title", label: t("jobs.checklist.title", { count: 8 }), done: title.trim().length >= 8, required: true },
        { key: "description", label: t("jobs.checklist.description", { count: 30 }), done: description.trim().length >= 30, required: true },
        { key: "price", label: t("jobs.checklist.price"), done: Number.isFinite(priceNumber) && priceNumber > 0, required: true },
        { key: "location", label: t("jobs.checklist.location"), done: location.trim().length > 0, required: false },
        { key: "images", label: t("jobs.checklist.images"), done: images > 0, required: false }
    ]
}
