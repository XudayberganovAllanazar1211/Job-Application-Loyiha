import { useCallback, useEffect, useState } from "react"
import { api } from "../api"
import { formatMoney } from "../jobs/jobFormat"
import { getLocale, t } from "../i18n/index.js"
import { WITHDRAWAL_NOTE_MAX, validateWithdrawal, withdrawalStatusKey } from "./withdrawals.js"

function formatDate(value) {
    if (!value) return ""
    const date = new Date(String(value).replace(" ", "T"))
    if (Number.isNaN(date.getTime())) return ""
    return date.toLocaleString(getLocale(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
}

// Withdrawal requests: the amount is reserved at once and FinJob staff pay it out (or
// reject it, which returns the money). `open` shows the request form.
export default function WithdrawalPanel({ balance, open, onClose, onWalletChanged, onNotice }) {
    const [items, setItems] = useState([])
    const [amount, setAmount] = useState("")
    const [note, setNote] = useState("")
    const [sending, setSending] = useState(false)
    const [cancellingId, setCancellingId] = useState(null)
    const [formError, setFormError] = useState("")

    const loadItems = useCallback(async () => {
        const result = await api("/wallet/withdrawals", { token: localStorage.getItem("token") || "" })
        if (Array.isArray(result?.items)) setItems(result.items)
    }, [])

    useEffect(() => {
        const loadOnMount = async () => {
            await loadItems()
        }
        loadOnMount()
    }, [loadItems])

    const pendingCount = items.filter((item) => item.status === "pending").length

    const submit = async (event) => {
        event.preventDefault()
        if (sending) return
        const problem = validateWithdrawal({ amount, balance, note: note.trim(), pendingCount })
        if (problem) {
            setFormError(t(problem))
            return
        }
        setFormError("")
        setSending(true)
        const result = await api("/wallet/withdrawals", {
            method: "POST",
            token: localStorage.getItem("token") || "",
            body: { amount: Number(amount), note: note.trim() }
        })
        setSending(false)
        if (result?.ok) {
            setAmount("")
            setNote("")
            onClose?.()
            onNotice?.(t("profile.withdrawals.requested"), true)
            await Promise.all([loadItems(), onWalletChanged?.()])
        } else {
            setFormError(result?.msg || t("profile.wallet.withdrawFailed"))
        }
    }

    const cancel = async (item) => {
        if (cancellingId) return
        if (!window.confirm(t("profile.withdrawals.cancelConfirm", { amount: formatMoney(item.amount) }))) return
        setCancellingId(item.id)
        const result = await api(`/wallet/withdrawals/${item.id}/cancel`, {
            method: "POST",
            token: localStorage.getItem("token") || ""
        })
        setCancellingId(null)
        onNotice?.(result?.ok ? t("profile.withdrawals.cancelled") : (result?.msg || t("profile.withdrawals.cancelFailed")), Boolean(result?.ok))
        await Promise.all([loadItems(), onWalletChanged?.()])
    }

    return (
        <>
            {open && (
                <form className="profile-withdraw-box profile-withdraw-request" onSubmit={submit} noValidate>
                    <div className="profile-withdraw-field">
                        <label htmlFor="withdraw-amount">{t("profile.wallet.withdrawAmount")}</label>
                        <div className="profile-withdraw-row">
                            <input
                                id="withdraw-amount"
                                className="input"
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                placeholder={t("profile.wallet.amountPlaceholder")}
                                value={amount}
                                onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
                                aria-describedby="withdraw-help"
                            />
                            <button type="button" className="btn btn-secondary" onClick={() => setAmount(String(Number(balance || 0)))}>{t("profile.wallet.withdrawAll")}</button>
                        </div>
                        <label htmlFor="withdraw-note" className="profile-withdraw-note-label">{t("profile.withdrawals.noteLabel")}</label>
                        <textarea
                            id="withdraw-note"
                            className="textarea profile-withdraw-note"
                            maxLength={WITHDRAWAL_NOTE_MAX}
                            rows={2}
                            placeholder={t("profile.withdrawals.notePlaceholder")}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            aria-describedby="withdraw-help"
                        />
                        <small id="withdraw-help" className="profile-withdraw-help">{t("profile.withdrawals.help")}</small>
                        {formError && <p className="profile-withdraw-error" role="alert">{formError}</p>}
                    </div>
                    <button type="submit" className="btn btn-primary" disabled={sending || !amount}>
                        {sending ? t("profile.withdrawals.sending") : t("profile.withdrawals.submit")}
                    </button>
                </form>
            )}

            {items.length > 0 && (
                <div className="profile-withdrawals" aria-labelledby="withdrawals-title">
                    <div className="profile-wallet-history-head">
                        <h4 id="withdrawals-title">{t("profile.withdrawals.title")}</h4>
                        {pendingCount > 0 && <span>{t("profile.withdrawals.pendingCount", { count: pendingCount })}</span>}
                    </div>
                    <ul className="profile-withdrawal-list">
                        {items.slice(0, 10).map((item) => (
                            <li key={item.id} className={`profile-withdrawal status-${item.status}`}>
                                <div className="profile-withdrawal-main">
                                    <strong>{formatMoney(item.amount)}</strong>
                                    <span className="profile-withdrawal-status">{t(withdrawalStatusKey(item.status))}</span>
                                </div>
                                <div className="profile-withdrawal-meta">
                                    <span>{formatDate(item.created_at)}</span>
                                    {item.status === "rejected" && item.admin_note && <span>{t("profile.withdrawals.reason", { reason: item.admin_note })}</span>}
                                </div>
                                {item.status === "pending" && (
                                    <button type="button" className="btn btn-secondary profile-withdrawal-cancel" disabled={cancellingId === item.id} onClick={() => cancel(item)}>
                                        {cancellingId === item.id ? t("profile.withdrawals.cancelling") : t("profile.withdrawals.cancel")}
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    )
}
