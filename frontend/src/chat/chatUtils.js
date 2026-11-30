// Pure helpers shared by the messenger pages (kept free of React so they can be unit tested).

export const GROUP_WINDOW_MS = 5 * 60 * 1000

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
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]
const WEEKDAYS = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"]

export function formatMessageDate(value, now = new Date()) {
    const date = toDate(value)
    if (!date) return "Sana noma’lum"
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (messageDateKey(date) === messageDateKey(now)) return "Bugun"
    if (messageDateKey(date) === messageDateKey(yesterday)) return "Kecha"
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
    if (messageDateKey(date) === messageDateKey(yesterday)) return "Kecha"
    const ageDays = (now.getTime() - date.getTime()) / 86400000
    if (ageDays >= 0 && ageDays < 7) return WEEKDAYS[date.getDay()]
    const dd = String(date.getDate()).padStart(2, "0")
    const mm = String(date.getMonth() + 1).padStart(2, "0")
    return `${dd}.${mm}.${String(date.getFullYear()).slice(-2)}`
}

export function formatLastSeen(value, now = Date.now()) {
    const date = toDate(value)
    if (!date) return ""
    const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60000)
    if (minutes < 1) return "hozirgina"
    if (minutes < 60) return `${minutes} daqiqa oldin`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} soat oldin`
    const days = Math.floor(hours / 24)
    if (days < 30) return `${days} kun oldin`
    const months = Math.floor(days / 30)
    if (months < 12) return `${months} oy oldin`
    return `${Math.floor(days / 365)} yil oldin`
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
    return item.attachment_type === "image" ? "🖼 Rasm" : `📎 ${item.attachment_name || "Fayl"}`
}

// One-line preview of a message (conversation list, reply quotes).
export function messagePreview(item, myId = "") {
    if (!item) return ""
    if (item.deleted) return "Xabar o‘chirildi"
    const text = String(item.message || "").replace(/\s+/g, " ").trim()
    const body = text || attachmentLabel(item) || "Xabar"
    const mine = myId !== "" && String(item.sender_id) === String(myId)
    return mine ? `Siz: ${body}` : body
}
