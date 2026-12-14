import { test } from "node:test"
import assert from "node:assert/strict"
import { buildTodos, greeting, groupMyJobs, profileCompleteness, suggestedJobs, todayLabel } from "./dashboardData.js"
import { getLanguage, setLanguage } from "../i18n/index.js"

test("greeting follows the time of day", () => {
    assert.equal(greeting(7), "Xayrli tong")
    assert.equal(greeting(14), "Xayrli kun")
    assert.equal(greeting(20), "Xayrli kech")
    assert.equal(greeting(2), "Xayrli tun")
})

test("greeting, date and to-do texts follow the interface language", () => {
    const before = getLanguage()
    const date = new Date(2026, 2, 5)
    try {
        setLanguage("uz")
        assert.equal(todayLabel(date), "5-mart, payshanba")
        assert.equal(buildTodos([{ id: 9, title: "Kran", user_id: 1, status: "active", proposal_count: 2 }], 1)[0].text, "“Kran” uchun 2 ta taklif keldi")
        setLanguage("ru")
        assert.equal(greeting(7), "Доброе утро")
        assert.match(todayLabel(date), /^Четверг, 5 марта$/)
        assert.equal(buildTodos([{ id: 9, title: "Кран", user_id: 1, status: "active", proposal_count: 5 }], 1)[0].text, "«Кран»: 5 предложений")
        setLanguage("en")
        assert.equal(greeting(14), "Good afternoon")
        assert.match(todayLabel(date), /Thursday/)
        assert.equal(buildTodos([{ id: 9, title: "Tap", user_id: 1, status: "active", proposal_count: 1 }], 1)[0].text, "“Tap”: 1 offer")
    } finally {
        setLanguage(before)
    }
})

const jobs = [
    { id: 1, title: "Pay me", user_id: 1, worker_id: 2, status: "payment_pending" },
    { id: 2, title: "Working", user_id: 3, worker_id: 1, status: "accepted", owner_finished: 1, worker_finished: 0 },
    { id: 3, title: "Offers", user_id: 1, worker_id: null, status: "active", proposal_count: 2 },
    { id: 4, title: "Rate", user_id: 1, worker_id: 2, status: "finished", rated_by_me: false },
    { id: 5, title: "Rated", user_id: 1, worker_id: 2, status: "finished", rated_by_me: true },
    { id: 6, title: "Other", user_id: 9, worker_id: null, status: "active", service_name: "Santexnika", created_at: "2026-01-01 10:00:00" },
    { id: 7, title: "Other new", user_id: 9, worker_id: null, status: "active", service_name: "Dizayn", created_at: "2026-02-01 10:00:00" }
]

test("groupMyJobs separates posted, in-progress and finished", () => {
    const groups = groupMyJobs(jobs, 1)
    assert.deepEqual(groups.posted.map((job) => job.id), [3])
    assert.deepEqual(groups.inProgress.map((job) => job.id), [1, 2])
    assert.deepEqual(groups.finished.map((job) => job.id), [4, 5])
})

test("buildTodos lists what needs attention, urgent first", () => {
    const todos = buildTodos(jobs, 1, [{ job_id: 2, unread: 3, other_name: "Ali" }])
    const keys = todos.map((todo) => todo.key)
    assert.deepEqual(keys.slice(0, 2).sort(), ["confirm-2", "pay-1"])
    assert.ok(keys.includes("props-3"))
    assert.ok(keys.includes("rate-4"))
    assert.ok(!keys.includes("rate-5"))
    assert.ok(keys.includes("chat-2"))
})

test("profileCompleteness counts filled parts", () => {
    assert.equal(profileCompleteness(null).percent, 0)
    const result = profileCompleteness({ first_name: "A", last_name: "B", bio: "short", skills: "React", portfolio: [] })
    assert.equal(result.percent, 40)
    assert.deepEqual(result.missing.map((item) => item.key), ["avatar", "bio", "portfolio"])
})

test("suggestedJobs prefers skill matches, then newest, excluding own jobs", () => {
    assert.deepEqual(suggestedJobs(jobs, 1, ["santexnika"]).map((item) => item.job.id), [6, 7])
    assert.deepEqual(suggestedJobs(jobs, 1, []).map((item) => item.job.id), [7, 6])
})

test("gettingStarted marks finished first steps", async () => {
    const { gettingStarted } = await import("./dashboardData.js")
    const steps = gettingStarted([
        { id: 1, user_id: 1, worker_id: 2, rated_by_me: false },
        { id: 2, user_id: 3, worker_id: 1, rated_by_me: true }
    ], 1, 40)
    assert.deepEqual(steps.map((step) => [step.key, step.done]), [["profile", false], ["post", true], ["work", true], ["rate", true]])
})

test("describeTransaction labels wallet rows and their direction", async () => {
    const { describeTransaction } = await import("./dashboardData.js")
    assert.deepEqual(describeTransaction({ type: "payment_hold", amount: -1 }), { label: "Ish uchun to‘lov", icon: "lock", amount: -1, incoming: false })
    assert.equal(describeTransaction({ type: "payment_release", amount: 0.98 }).incoming, true)
    assert.equal(describeTransaction({ type: "mystery", amount: 5 }).label, "Hamyondagi harakat")
})
