import { useState } from "react"
import { api } from "../api"
import { REPORT_REASONS, reportTarget, reportTitle } from "./jobReport"
import { t } from "../i18n/index.js"

// Report form for the other participant of a job (owner <-> worker).
// onDone(tone, text) is called after sending; onCancel closes the form.
export default function ReportJobPanel({ job, userId, token, onDone, onCancel, className = "" }) {
    const [reason, setReason] = useState("")
    const [details, setDetails] = useState("")
    const [sending, setSending] = useState(false)
    const target = reportTarget(job, userId)

    if (!target) return null

    const submit = async (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!reason || sending) return
        setSending(true)
        let result = null
        try {
            result = await api("/report", {
                method: "POST",
                body: { job_id: job.id, reported_user_id: target.userId, reason, details: details.trim() },
                token
            })
        } catch {
            result = null
        }
        setSending(false)
        if (result?.ok) {
            setReason("")
            setDetails("")
            onDone?.("ok", t("jobs.report.sent"))
        } else {
            onDone?.("warn", result?.msg || t("jobs.report.failed"))
        }
    }

    const titleId = `report-title-${job.id}`
    return (
        <section className={`report-panel ${className}`.trim()} aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
            <form className="report-form" onSubmit={submit}>
                <h3 id={titleId}>{reportTitle(target)}</h3>
                <label className="report-field">
                    <span>{t("jobs.report.reason")}</span>
                    <select className="select" value={reason} onChange={(event) => setReason(event.target.value)} required>
                        <option value="">{t("jobs.report.chooseReason")}</option>
                        {REPORT_REASONS.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}
                    </select>
                </label>
                <label className="report-field">
                    <span>{t("jobs.report.details")}</span>
                    <textarea
                        className="textarea"
                        maxLength={2000}
                        placeholder={t("jobs.report.detailsPlaceholder")}
                        value={details}
                        onChange={(event) => setDetails(event.target.value)}
                    />
                </label>
                <div className="actions">
                    <button type="submit" className="btn btn-danger" disabled={!reason || sending}>
                        {sending ? t("jobs.report.sending") : t("jobs.report.send")}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={onCancel}>{t("jobs.cancel")}</button>
                </div>
            </form>
        </section>
    )
}
