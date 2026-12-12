import { test } from "node:test"
import assert from "node:assert/strict"
import {
    formatLastSeen,
    formatListTime,
    formatMessageDate,
    getInitials,
    isGroupedWith,
    jobStatusLabel,
    messagePreview,
    splitLinks
} from "./chatUtils.js"
import { getLanguage, setLanguage } from "../i18n/index.js"

test("getInitials takes the first letter of up to two words", () => {
    assert.equal(getInitials("ali valiyev"), "AV")
    assert.equal(getInitials("  Bobur  "), "B")
    assert.equal(getInitials(""), "?")
})

test("splitLinks separates http links and trims trailing punctuation", () => {
    assert.deepEqual(splitLinks("see https://finjob.uz/jobs, ok"), [
        { type: "text", value: "see " },
        { type: "link", value: "https://finjob.uz/jobs" },
        { type: "text", value: ", ok" }
    ])
    assert.deepEqual(splitLinks("no links here"), [{ type: "text", value: "no links here" }])
    assert.deepEqual(splitLinks("javascript:alert(1)"), [{ type: "text", value: "javascript:alert(1)" }])
})

test("isGroupedWith groups same sender within five minutes on the same day", () => {
    const a = { sender_id: 1, sent_at: "2026-03-10T10:00:00" }
    assert.equal(isGroupedWith(a, { sender_id: 1, sent_at: "2026-03-10T10:04:00" }), true)
    assert.equal(isGroupedWith(a, { sender_id: 1, sent_at: "2026-03-10T10:06:00" }), false)
    assert.equal(isGroupedWith(a, { sender_id: 2, sent_at: "2026-03-10T10:01:00" }), false)
    assert.equal(isGroupedWith(null, a), false)
})

test("messagePreview handles deleted, own and attachment-only messages", () => {
    assert.equal(messagePreview({ deleted: true, message: "secret" }), "Xabar o‘chirildi")
    assert.equal(messagePreview({ sender_id: 5, message: "Salom\nqalay" }, "5"), "Siz: Salom qalay")
    assert.equal(messagePreview({ sender_id: 6, message: "", attachment_type: "image" }, "5"), "🖼 Rasm")
    assert.equal(messagePreview({ sender_id: 6, message: "", attachment_type: "pdf", attachment_name: "a.pdf" }, "5"), "📎 a.pdf")
})

test("formatListTime and formatMessageDate use relative labels", () => {
    const now = new Date(2026, 2, 12, 15, 0)
    assert.equal(formatListTime(new Date(2026, 2, 12, 9, 5), now), "09:05")
    assert.equal(formatListTime(new Date(2026, 2, 11, 9, 5), now), "Kecha")
    assert.equal(formatListTime(new Date(2025, 0, 3, 9, 5), now), "03.01.25")
    assert.equal(formatMessageDate(new Date(2026, 2, 12, 1, 0), now), "Bugun")
    assert.equal(formatMessageDate(new Date(2026, 0, 5), now), "5-yanvar")
    assert.equal(formatMessageDate(new Date(2025, 0, 5), now), "5-yanvar, 2025")
})

test("formatLastSeen and jobStatusLabel give short Uzbek labels", () => {
    const now = new Date(2026, 2, 12, 15, 0).getTime()
    assert.equal(formatLastSeen(new Date(now - 20 * 1000), now), "hozirgina")
    assert.equal(formatLastSeen(new Date(now - 5 * 60000), now), "5 daqiqa oldin")
    assert.equal(formatLastSeen(new Date(now - 3 * 3600000), now), "3 soat oldin")
    assert.equal(jobStatusLabel("pending_finish"), "Yakunlash kutilmoqda")
    assert.equal(jobStatusLabel("active"), "")
})

test("Russian and English use their own words and Intl dates", () => {
    const before = getLanguage()
    const now = new Date(2026, 2, 12, 15, 0)
    try {
        setLanguage("ru")
        assert.equal(messagePreview({ deleted: true }), "Сообщение удалено")
        assert.equal(messagePreview({ sender_id: 5, message: "Привет" }, "5"), "Вы: Привет")
        assert.equal(formatListTime(new Date(2026, 2, 11, 9, 5), now), "Вчера")
        assert.equal(formatListTime(new Date(2025, 0, 3, 9, 5), now), "03.01.25")
        assert.equal(formatMessageDate(new Date(2026, 0, 5), now), "5 января")
        assert.equal(formatLastSeen(new Date(now.getTime() - 5 * 60000), now.getTime()), "5 минут назад")
        assert.equal(formatLastSeen(new Date(now.getTime() - 2 * 60000), now.getTime()), "2 минуты назад")

        setLanguage("en")
        assert.equal(messagePreview({ sender_id: 6, message: "", attachment_type: "image" }, "5"), "🖼 Photo")
        assert.equal(formatMessageDate(new Date(2026, 2, 12, 1, 0), now), "Today")
        assert.equal(formatMessageDate(new Date(2025, 0, 5), now), "January 5, 2025")
        assert.equal(formatLastSeen(new Date(now.getTime() - 60000), now.getTime()), "1 minute ago")
        assert.equal(jobStatusLabel("accepted"), "In progress")
    } finally {
        setLanguage(before)
    }
})
