import { useState } from "react"
import { api } from "../api"
import { REPORT_REASONS, reportTarget, reportTitle } from "./jobReport"

const SENT_MESSAGE = "Shikoyatingiz qabul qilindi."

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
        if (result?.msg === SENT_MESSAGE) {
            setReason("")
            setDetails("")
            onDone?.("ok", "Shikoyatingiz yuborildi. Administrator ko‘rib chiqadi.")
        } else {
            onDone?.("warn", result?.msg || "Shikoyat yuborishda xatolik yuz berdi.")
        }
    }

    const titleId = `report-title-${job.id}`
    return (
        <section className={`report-panel ${className}`.trim()} aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
            <form className="report-form" onSubmit={submit}>
                <h3 id={titleId}>{reportTitle(target)}</h3>
                <label className="report-field">
                    <span>Sabab</span>
                    <select className="select" value={reason} onChange={(event) => setReason(event.target.value)} required>
                        <option value="">Sababni tanlang</option>
                        {REPORT_REASONS.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                </label>
                <label className="report-field">
                    <span>Tafsilot (ixtiyoriy)</span>
                    <textarea
                        className="textarea"
                        maxLength={2000}
                        placeholder="Nima bo‘lganini qisqacha yozing..."
                        value={details}
                        onChange={(event) => setDetails(event.target.value)}
                    />
                </label>
                <div className="actions">
                    <button type="submit" className="btn btn-danger" disabled={!reason || sending}>
                        {sending ? "Yuborilmoqda..." : "Yuborish"}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={onCancel}>Bekor qilish</button>
                </div>
            </form>
        </section>
    )
}
