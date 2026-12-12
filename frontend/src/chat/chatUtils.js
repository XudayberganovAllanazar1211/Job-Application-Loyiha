// Pure helpers shared by the messenger pages (kept free of React so they can be unit tested).
import { getLanguage, getLocale, t } from "../i18n/index.js"

export const GROUP_WINDOW_MS = 5 * 60 * 1000

const JOB_STATUS_KEYS = {
    payment_pending: "chat.status.paymentPending",
    accepted: "chat.status.accepted",
    pending_finish: "chat.status.pendingFinish",
    finished: "chat.status.finished"
}

// Short job status shown in the chat header and the conversation list ("" when not shown).
export function jobStatusLabel(status) {
    const key = JOB_STATUS_KEYS[status]
    return key ? t(key) : ""
}

// Uzbek keeps the hand-written formats below; Russian and English use Intl.
function usesIntl() {
    return getLanguage() !== "uz"
}

const intlFormatters = new Map()
function intlFormat(date, options) {
    const locale = getLocale()
    const cacheKey = `${locale}|${JSON.stringify(options)}`
    let formatter = intlFormatters.get(cacheKey)
    if (!formatter) {
        formatter = new Intl.DateTimeFormat(locale, options)
        intlFormatters.set(cacheKey, formatter)
    }
    return formatter.format(date)
}

export function getAvatarSrc(url, apiBase) {
    if (!url) return ""
    return url.startsWith("http://") || url.startsWith("https://") ? url : apiBase + url
}

export function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean)
    return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?"
}

function toDate(value) {
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}

export function messageDateKey(value) {
    const date = toDate(value)
    if (!date) return ""
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${date.getFullYear()}-${month}-${day}`
}

export function formatMessageTime(value) {
    const date = toDate(value)
    if (!date) return "--:--"
    if (usesIntl()) return intlFormat(date, { timeStyle: "short" })
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]
const WEEKDAYS = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"]

export function formatMessageDate(value, now = new Date()) {
    const date = toDate(value)
    if (!date) return t("chat.date.unknown")
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (messageDateKey(date) === messageDateKey(now)) return t("chat.date.today")
    if (messageDateKey(date) === messageDateKey(yesterday)) return t("chat.date.yesterday")
    if (usesIntl()) {
        const sameYear = date.getFullYear() === now.getFullYear()
        return intlFormat(date, sameYear ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" })
    }
    const label = `${date.getDate()}-${MONTHS[date.getMonth()]}`
    return date.getFullYear() === now.getFullYear() ? label : `${label}, ${date.getFullYear()}`
}

// Short time for the conversation list: "14:05", "Kecha", "Chor", "12.03.25".
export function formatListTime(value, now = new Date()) {
    const date = toDate(value)
    if (!date) return ""
    if (messageDateKey(date) === messageDateKey(now)) return formatMessageTime(date)
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (messageDateKey(date) === messageDateKey(yesterday)) return t("chat.date.yesterday")
    const ageDays = (now.getTime() - date.getTime()) / 86400000
    if (ageDays >= 0 && ageDays < 7) {
        if (!usesIntl()) return WEEKDAYS[date.getDay()]
        const weekday = intlFormat(date, { weekday: "short" })
        return weekday.charAt(0).toUpperCase() + weekday.slice(1)
    }
    if (usesIntl()) return intlFormat(date, { day: "2-digit", month: "2-digit", year: "2-digit" })
    const dd = String(date.getDate()).padStart(2, "0")
    const mm = String(date.getMonth() + 1).padStart(2, "0")
    return `${dd}.${mm}.${String(date.getFullYear()).slice(-2)}`
}

export function formatLastSeen(value, now = Date.now()) {
    const date = toDate(value)
    if (!date) return ""
    const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60000)
    if (minutes < 1) return t("chat.time.justNow")
    if (minutes < 60) return t("chat.time.minutesAgo", { count: minutes })
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return t("chat.time.hoursAgo", { count: hours })
    const days = Math.floor(hours / 24)
    if (days < 30) return t("chat.time.daysAgo", { count: days })
    const months = Math.floor(days / 30)
    if (months < 12) return t("chat.time.monthsAgo", { count: months })
    return t("chat.time.yearsAgo", { count: Math.floor(days / 365) })
}

const LINK_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)"'’])/gi

// Splits text into plain parts and http(s) links, so links can be rendered without innerHTML.
export function splitLinks(text) {
    const value = String(text || "")
    const parts = []
    let last = 0
    for (const match of value.matchAll(LINK_PATTERN)) {
        if (match.index > last) parts.push({ type: "text", value: value.slice(last, match.index) })
        parts.push({ type: "link", value: match[0] })
        last = match.index + match[0].length
    }
    if (last < value.length) parts.push({ type: "text", value: value.slice(last) })
    return parts
}

// Consecutive messages from the same sender within a few minutes share one avatar and tail.
export function isGroupedWith(previous, current) {
    if (!previous || !current) return false
    if (String(previous.sender_id) !== String(current.sender_id)) return false
    const a = toDate(previous.sent_at)
    const b = toDate(current.sent_at)
    if (!a || !b) return false
    return messageDateKey(a) === messageDateKey(b) && Math.abs(b - a) <= GROUP_WINDOW_MS
}

export function attachmentLabel(item) {
    if (!item?.attachment_type && !item?.attachment_name) return ""
    return item.attachment_type === "image" ? `🖼 ${t("chat.attachment.image")}` : `📎 ${item.attachment_name || t("chat.attachment.file")}`
}

// One-line preview of a message (conversation list, reply quotes).
export function messagePreview(item, myId = "") {
    if (!item) return ""
    if (item.deleted) return t("chat.message.deleted")
    const text = String(item.message || "").replace(/\s+/g, " ").trim()
    const body = text || attachmentLabel(item) || t("chat.message.fallback")
    const mine = myId !== "" && String(item.sender_id) === String(myId)
    return mine ? t("chat.message.mine", { text: body }) : body
}
