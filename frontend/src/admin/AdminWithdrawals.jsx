import { useCallback, useEffect, useState } from "react"
import { api } from "../api"
import { formatMoney } from "../jobs/jobFormat"
import { t } from "../i18n/index.js"
import { withdrawalStatusKey } from "../profile/withdrawals.js"

const STATUSES = ["pending", "paid", "rejected", "cancelled"]

// Withdrawal requests waiting for a payout. "Mark as paid" is only for money that has
// actually been sent outside FinJob; "Decline" returns the reserved amount to the user.
// Nobody can review their own request (the server refuses it as well).
export default function AdminWithdrawals({ token, currentUserId, onNotice, onPendingCount }) {
    const [status, setStatus] = useState("pending")
    const [items, setItems] = useState([])
    const [loading, setLoading] = useState(true)
    const [busyId, setBusyId] = useState(null)

    const load = useCallback(async (nextStatus) => {
        const result = await api(`/admin/withdrawals?status=${encodeURIComponent(nextStatus)}`, { token })
        if (result?.ok) {
            setItems(Array.isArray(result.items) ? result.items : [])
            onPendingCount?.(Number(result.pending_count || 0))
        } else {
            onNotice?.("warn", result?.msg || t("admin.withdrawals.loadFailed"))
        }
        setLoading(false)
    }, [token, onNotice, onPendingCount])

    useEffect(() => {
        const run = async () => {
            await load(status)
        }
        run()
    }, [load, status])

    const decide = async (item, decision) => {
        if (busyId) return
        let note = ""
        if (decision === "approve") {
            const answer = window.prompt(t("admin.withdrawals.approvePrompt", { amount: formatMoney(item.amount), username: item.username }))
            if (answer === null) return
            note = answer.trim()
        } else {
            const answer = window.prompt(t("admin.withdrawals.rejectPrompt", { amount: formatMoney(item.amount), username: item.username }))
            if (answer === null) return
            note = answer.trim()
            if (!note) {
                onNotice?.("warn", t("admin.withdrawals.reasonRequired"))
                return
            }
        }
        setBusyId(item.id)
        const result = await api(`/admin/withdrawals/${item.id}/${decision}`, { method: "POST", token, body: { note } })
        setBusyId(null)
        onNotice?.(result?.ok ? "ok" : "warn", result?.msg || (result?.ok ? t("admin.notice.saved") : t("admin.notice.failed")))
        await load(status)
    }

    return (
        <div className="admin-section">
            <p className="admin-withdrawals-intro">{t("admin.withdrawals.intro")}</p>
            <div className="admin-filters">
                <select className="select" value={status} aria-label={t("admin.col.status")} onChange={(event) => { setLoading(true); setStatus(event.target.value) }}>
                    {STATUSES.map((key) => <option key={key} value={key}>{t(withdrawalStatusKey(key))}</option>)}
                </select>
            </div>
            <div className="admin-table-wrap">
                <table className="admin-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>{t("admin.withdrawals.col.user")}</th>
                            <th>{t("admin.withdrawals.col.amount")}</th>
                            <th>{t("admin.withdrawals.col.note")}</th>
                            <th>{t("admin.col.date")}</th>
                            <th>{t("admin.col.status")}</th>
                            <th>{t("admin.withdrawals.col.actions")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item) => {
                            const own = String(item.user_id) === String(currentUserId)
                            return (
                                <tr key={item.id}>
                                    <td>#{item.id}</td>
                                    <td>@{item.username || "—"}<small className="admin-withdrawal-balance">{t("admin.withdrawals.balanceLeft", { amount: formatMoney(item.balance) })}</small></td>
                                    <td><strong>{formatMoney(item.amount)}</strong></td>
                                    <td>{item.note || "—"}{item.admin_note && <small className="admin-withdrawal-balance">{t("admin.withdrawals.adminNote", { note: item.admin_note })}</small>}</td>
                                    <td>{item.created_at ? String(item.created_at).replace("T", " ").slice(0, 16) : "—"}</td>
                                    <td>{t(withdrawalStatusKey(item.status))}</td>
                                    <td>
                                        {item.status === "pending" && !own && (
                                            <div className="admin-row-actions">
                                                {item.deposits_under_review > 0
                                                    ? <small className="admin-withdrawal-warning" role="note">{t("admin.withdrawals.depositReview")}</small>
                                                    : <button type="button" className="btn btn-primary admin-small-btn" disabled={busyId === item.id} onClick={() => decide(item, "approve")}>{t("admin.withdrawals.markPaid")}</button>}
                                                <button type="button" className="btn btn-secondary admin-small-btn" disabled={busyId === item.id} onClick={() => decide(item, "reject")}>{t("admin.withdrawals.decline")}</button>
                                            </div>
                                        )}
                                        {item.status === "pending" && own && <span className="muted">{t("admin.withdrawals.ownRequest")}</span>}
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            {!loading && !items.length && <div className="empty-state">{t("admin.withdrawals.empty")}</div>}
            {loading && <div className="muted" style={{ padding: 16 }}>{t("admin.loading")}</div>}
        </div>
    )
}
