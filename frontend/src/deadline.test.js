import test from "node:test"
import assert from "node:assert/strict"
import { daysUntil, deadlineStatus, toIsoDate, todayIso, maxDeadlineIso, MAX_DEADLINE_DAYS } from "./deadline.js"
import { getLanguage, setLanguage } from "./i18n/index.js"

function offset(days) {
    const date = new Date()
    date.setDate(date.getDate() + days)
    return toIsoDate(date)
}

test("daysUntil counts whole local days", () => {
    assert.equal(daysUntil(todayIso()), 0)
    assert.equal(daysUntil(offset(1)), 1)
    assert.equal(daysUntil(offset(-1)), -1)
    assert.equal(daysUntil(offset(30)), 30)
})

test("daysUntil ignores missing or malformed dates", () => {
    assert.equal(daysUntil(""), null)
    assert.equal(daysUntil(null), null)
    assert.equal(daysUntil("30-11-2026"), null)
})

test("deadlineStatus labels and tones", () => {
    assert.deepEqual(deadlineStatus(offset(-2)), { tone: "expired", label: "Muddati o‘tgan", days: -2 })
    assert.deepEqual(deadlineStatus(todayIso()), { tone: "urgent", label: "Bugun tugaydi", days: 0 })
    assert.equal(deadlineStatus(offset(3)).tone, "urgent")
    assert.equal(deadlineStatus(offset(4)).tone, "normal")
    assert.equal(deadlineStatus(offset(4)).label, "4 kun qoldi")
    assert.equal(deadlineStatus(""), null)
})

test("deadlineStatus labels follow the interface language", () => {
    const before = getLanguage()
    try {
        setLanguage("ru")
        assert.equal(deadlineStatus(offset(4)).label, "Осталось 4 дня")
        assert.equal(deadlineStatus(offset(5)).label, "Осталось 5 дней")
        assert.equal(deadlineStatus(todayIso()).label, "Срок сегодня")
        setLanguage("en")
        assert.equal(deadlineStatus(offset(1)).label, "1 day left")
        assert.equal(deadlineStatus(offset(-1)).label, "Deadline passed")
    } finally {
        setLanguage(before)
    }
})

test("maxDeadlineIso matches the backend limit", () => {
    assert.equal(daysUntil(maxDeadlineIso()), MAX_DEADLINE_DAYS)
})
