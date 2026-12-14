import { test } from "node:test"
import assert from "node:assert/strict"
import { REPORTABLE_STATUSES, REPORT_REASONS, canReportJob, reportTarget, reportTitle } from "./jobReport.js"
import { getLanguage, setLanguage, t } from "../i18n/index.js"

const job = { id: 7, user_id: 1, worker_id: 2, status: "accepted" }

test("owner reports the worker and the worker reports the owner", () => {
    assert.deepEqual(reportTarget(job, 1), { userId: 2, role: "worker" })
    assert.deepEqual(reportTarget(job, "2"), { userId: 1, role: "owner" })
    assert.equal(reportTitle(reportTarget(job, 1)), "Bajaruvchi ustidan shikoyat")
    assert.equal(reportTitle(reportTarget(job, 2)), "Ish egasi ustidan shikoyat")
})

test("report titles and reasons are translated, the sent reason is not", () => {
    const before = getLanguage()
    try {
        setLanguage("en")
        assert.equal(reportTitle(reportTarget(job, 1)), "Report the worker")
        assert.equal(reportTitle(reportTarget(job, 2)), "Report the client")
        assert.equal(t(REPORT_REASONS[0].labelKey), "Fraud or scam")
        assert.equal(REPORT_REASONS[0].value, "Firibgarlik yoki aldov")
    } finally {
        setLanguage(before)
    }
})

test("finished jobs can still be reported, like the backend allows", () => {
    for (const status of REPORTABLE_STATUSES) {
        assert.equal(canReportJob({ ...job, status }, 1), true, status)
    }
    assert.equal(canReportJob({ ...job, status: "FINISHED" }, 1), true)
})

test("no report without a worker, for outsiders or in other states", () => {
    assert.equal(canReportJob({ ...job, worker_id: null }, 1), false)
    assert.equal(canReportJob(job, 3), false)
    assert.equal(canReportJob(job, null), false)
    assert.equal(canReportJob(job, ""), false)
    assert.equal(canReportJob({ ...job, status: "cancelled" }, 1), false)
    assert.equal(canReportJob({ ...job, status: "expired" }, 1), false)
    assert.equal(canReportJob(null, 1), false)
})

test("any other member can report the poster of an open job, once it is taken only participants", () => {
    const open = { id: 9, user_id: 1, worker_id: null, status: "active" }
    assert.deepEqual(reportTarget(open, 3), { userId: 1, role: "posting" })
    assert.equal(canReportJob(open, 1), false) // the owner has nobody to report yet
    assert.equal(canReportJob({ ...open, status: "payment_pending", worker_id: 2 }, 3), false)
    assert.equal(canReportJob(open, null), false) // visitors must sign in first
    const before = getLanguage()
    try {
        setLanguage("en")
        assert.equal(reportTitle(reportTarget(open, 3)), "Report this posting")
    } finally {
        setLanguage(before)
    }
})
