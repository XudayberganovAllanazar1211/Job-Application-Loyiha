import { test } from "node:test"
import assert from "node:assert/strict"
import {
    formatListTime,
    formatMessageDate,
    getInitials,
    isGroupedWith,
    messagePreview,
    splitLinks
} from "./chatUtils.js"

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
