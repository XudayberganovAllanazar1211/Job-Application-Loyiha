import { test } from "node:test"
import assert from "node:assert/strict"
import { REPORTABLE_STATUSES, canReportJob, reportTarget, reportTitle } from "./jobReport.js"

const job = { id: 7, user_id: 1, worker_id: 2, status: "accepted" }

test("owner reports the worker and the worker reports the owner", () => {
    assert.deepEqual(reportTarget(job, 1), { userId: 2, role: "worker" })
    assert.deepEqual(reportTarget(job, "2"), { userId: 1, role: "owner" })
    assert.equal(reportTitle(reportTarget(job, 1)), "Bajaruvchi haqida shikoyat")
    assert.equal(reportTitle(reportTarget(job, 2)), "Ish egasi haqida shikoyat")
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
