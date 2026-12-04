// Pure formatting helpers for job cards, details and the create form.

export const JOB_STATUS_LABELS = {
    active: "Faol",
    payment_pending: "To‘lov kutilmoqda",
    accepted: "Jarayonda",
    pending_finish: "Tasdiqlash kutilmoqda",
    finished: "Yakunlangan"
}

export function statusLabel(status) {
    const key = String(status || "").trim().toLowerCase()
    return JOB_STATUS_LABELS[key] || key
}

// "1 500 000" (space-grouped, no decimals unless needed).
export function formatPrice(value) {
    const number = Number(value)
    if (value === "" || value == null || !Number.isFinite(number)) return ""
    const [whole, fraction] = (Math.round(number * 100) / 100).toString().split(".")
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")
    return fraction ? `${grouped},${fraction}` : grouped
}

export function formatMoney(value, currency = "UZS") {
    const amount = formatPrice(value)
    if (!amount) return "Kelishiladi"
    return `${amount} ${currency === "UZS" ? "so‘m" : currency}`
}

function parseDate(value) {
    if (!value) return null
    const date = new Date(String(value).replace(" ", "T"))
    return Number.isNaN(date.getTime()) ? null : date
}

export function formatTimeAgo(value, now = Date.now()) {
    const created = parseDate(value)
    if (!created) return "Vaqt noma’lum"
    const seconds = Math.max(0, Math.floor((now - created.getTime()) / 1000))
    if (seconds < 60) return "Hozirgina"
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes} daqiqa oldin`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} soat oldin`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days} kun oldin`
    if (days < 30) return `${Math.floor(days / 7)} hafta oldin`
    if (days < 365) return `${Math.floor(days / 30)} oy oldin`
    return `${Math.floor(days / 365)} yil oldin`
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]

// "5-mart, 2026" for dates and datetimes.
export function formatDate(value) {
    const date = parseDate(value)
    if (!date) return "—"
    return `${date.getDate()}-${MONTHS[date.getMonth()]}, ${date.getFullYear()}`
}

export function personName(first, last, username) {
    return `${first || ""} ${last || ""}`.trim() || username || "Noma’lum"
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
        { key: "service", label: "Soha tanlangan", done: services > 0, required: true },
        { key: "title", label: "Sarlavha (kamida 8 belgi)", done: title.trim().length >= 8, required: true },
        { key: "description", label: "Tavsif (kamida 30 belgi)", done: description.trim().length >= 30, required: true },
        { key: "price", label: "Narx kiritilgan", done: Number.isFinite(priceNumber) && priceNumber > 0, required: true },
        { key: "location", label: "Manzil (ixtiyoriy)", done: location.trim().length > 0, required: false },
        { key: "images", label: "Kamida bitta rasm", done: images > 0, required: false }
    ]
}
