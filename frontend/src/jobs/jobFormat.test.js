import { test } from "node:test"
import assert from "node:assert/strict"
import {
    formatMoney,
    formatPrice,
    formatTimeAgo,
    jobFormChecklist,
    jobServices,
    proposalHighlights,
    similarJobs
} from "./jobFormat.js"

test("formatPrice groups thousands with spaces", () => {
    assert.equal(formatPrice(1500000), "1 500 000")
    assert.equal(formatPrice("250000.5"), "250 000,5")
    assert.equal(formatPrice(""), "")
    assert.equal(formatMoney(null), "Kelishiladi")
    assert.equal(formatMoney(1000), "1 000 so‘m")
})

test("formatTimeAgo uses relative units", () => {
    const now = new Date("2026-03-10T12:00:00").getTime()
    assert.equal(formatTimeAgo("2026-03-10 11:59:30", now), "Hozirgina")
    assert.equal(formatTimeAgo("2026-03-10 09:00:00", now), "3 soat oldin")
    assert.equal(formatTimeAgo("2026-02-24 12:00:00", now), "2 hafta oldin")
    assert.equal(formatTimeAgo("bad", now), "Vaqt noma’lum")
})

test("similarJobs matches active jobs by shared service", () => {
    const jobs = [
        { id: 1, service_name: "Santexnika", status: "active", created_at: "2026-01-01 10:00:00" },
        { id: 2, service_name: "Elektr, Santexnika", status: "active", created_at: "2026-01-03 10:00:00" },
        { id: 3, service_name: "Santexnika", status: "finished", created_at: "2026-01-04 10:00:00" },
        { id: 4, service_name: "Dizayn", status: "active", created_at: "2026-01-05 10:00:00" },
        { id: 5, service_name: "santexnika", status: "active", created_at: "2026-01-02 10:00:00" }
    ]
    assert.deepEqual(similarJobs(jobs[0], jobs).map((job) => job.id), [2, 5])
    assert.deepEqual(jobServices(jobs[1]), ["Elektr", "Santexnika"])
})

test("proposalHighlights marks cheapest and best rated only with a choice", () => {
    assert.deepEqual(proposalHighlights([{ id: 1, status: "pending", price: 10 }]), {})
    const result = proposalHighlights([
        { id: 1, status: "pending", price: 500, average_rating: 4.9 },
        { id: 2, status: "pending", price: 300, average_rating: 4.1 },
        { id: 3, status: "rejected", price: 100, average_rating: 5 }
    ])
    assert.deepEqual(result, { cheapestId: 2, topRatedId: 1 })
})

test("jobFormChecklist reports required parts", () => {
    const empty = jobFormChecklist({})
    assert.equal(empty.filter((item) => item.required && !item.done).length, 4)
    assert.equal(empty.find((item) => item.key === "location").required, false)
    const full = jobFormChecklist({ services: 1, title: "Oshxona jo‘mragini almashtirish", description: "x".repeat(40), price: "200000", location: "Toshkent", images: 1 })
    assert.equal(full.every((item) => item.done), true)
})
