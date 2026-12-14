import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import { formatDate, formatMoney, formatTimeAgo } from "../jobs/jobFormat"
import { describeTransaction } from "../dashboard/dashboardData"
import { t } from "../i18n/index.js"

// Keys only: t() runs during render, so the labels follow the chosen language.
const STATUS = {
    pending: { labelKey: "payments.status.pending", tone: "pending" },
    paid: { labelKey: "payments.status.paid", tone: "held" },
    held: { labelKey: "payments.status.held", tone: "held" },
    released: { labelKey: "payments.status.released", tone: "done" },
    refunded: { labelKey: "payments.status.refunded", tone: "refund" },
    failed: { labelKey: "payments.status.failed", tone: "error" }
}

function statusInfo(status) {
    const known = STATUS[status]
    return known ? { label: t(known.labelKey), tone: known.tone } : { label: status || "—", tone: "pending" }
}

// Click and Payme are brand names and stay as they are.
const PROVIDER_KEYS = { dummy: "payments.provider.test", wallet: "payments.provider.wallet" }
const PROVIDER_BRANDS = { click: "Click", payme: "Payme" }

function providerLabel(provider) {
    if (PROVIDER_KEYS[provider]) return t(PROVIDER_KEYS[provider])
    return PROVIDER_BRANDS[provider] || provider
}

const PAYMENT_STEPS = ["payments.steps.paid", "payments.steps.held", "payments.steps.finished", "payments.steps.released"]

// Protected payment progress for one job: paid -> held -> released.
function PaymentSteps({ status }) {
    const reached = { pending: 0, failed: 0, paid: 2, held: 2, refunded: 2, released: 4 }[status] ?? 0
    return (
        <ol className="pay-steps" aria-label={t("payments.steps.label")}>
            {PAYMENT_STEPS.map((labelKey, index) => (
                <li key={labelKey} className={index < reached ? "done" : index === reached ? "current" : ""}>
                    <span className="pay-step-dot" aria-hidden="true">{index < reached ? <Icon name="check" size={13} strokeWidth={3} /> : index + 1}</span>
                    <span>{t(labelKey)}</span>
                </li>
            ))}
        </ol>
    )
}

export default function Payments() {
    const { jobId } = useParams()
    const location = useLocation()
    const [searchParams] = useSearchParams()
    const [payment, setPayment] = useState(null)
    const [payments, setPayments] = useState([])
    const [loading, setLoading] = useState(true)
    const [creating, setCreating] = useState(false)
    const [notice, setNotice] = useState(location.state?.notice || "")
    const [error, setError] = useState("")
    const [wallet, setWallet] = useState({ balance: 0, transactions: [] })
    const [tab, setTab] = useState("payments")
    const token = localStorage.getItem("token") || ""
    const navigate = useNavigate()

    const loadWallet = useCallback(async () => {
        const result = await api("/wallet", { token })
        if (result?.balance !== undefined) setWallet(result)
    }, [token])

    const loadHistory = useCallback(async () => {
        const result = await api("/payments", { token })
        if (Array.isArray(result)) setPayments(result)
    }, [token])

    useEffect(() => {
        const load = async () => {
            setLoading(true)
            setError("")
            if (jobId) {
                const access = await api("/payments/job/" + jobId, { token })

                if (access?.ok === false && [403, 404].includes(Number(access.status))) {
                    navigate("/payments", {
                        replace: true,
                        state: { notice: t("payments.notice.notFound") }
                    })
                    return
                }

                if (access?.payment_uuid) {
                    setPayment(access)
                } else if (access?.payment_ready) {
                    const result = await api("/payments/create/" + jobId, { method: "POST", token })
                    if (result?.payment_uuid) {
                        setPayment(result)
                    } else if (result?.msg === "already_paid") {
                        setPayment({ status: "paid" })
                    } else {
                        setError(result?.msg || t("payments.error.create"))
                    }
                } else if (access?.msg) {
                    setError(access.msg)
                }
            }
            await loadHistory()
            await loadWallet()
            setLoading(false)
        }
        load()
    }, [jobId, token, navigate, loadHistory, loadWallet])

    useEffect(() => {
        const paymentUuid = searchParams.get("payment")
        if (!paymentUuid) return

        const check = async () => {
            const result = await api("/payments/" + paymentUuid, { token })
            if (result?.ok === false && [403, 404].includes(Number(result.status))) {
                navigate("/payments", {
                    replace: true,
                    state: { notice: t("payments.notice.notFound") }
                })
                return
            }
            if (result?.payment_uuid) setPayment(result)
        }
        check()
    }, [searchParams, token, navigate])

    const startPayment = async () => {
        if (!jobId || creating) return
        setCreating(true)
        setError("")
        setNotice("")
        const result = await api("/payments/create/" + jobId, { method: "POST", token })
        setCreating(false)

        if (result?.checkout_url) {
            window.location.href = result.checkout_url
            return
        }
        if (result?.msg === "already_paid") {
            setPayment({ status: "paid" })
            setNotice(t("payments.notice.alreadyPaid"))
            return
        }
        setError(result?.msg || t("payments.error.create"))
    }

    const dummyPay = async () => {
        if (!jobId || creating) return
        setCreating(true)
        setError("")
        setNotice("")
        const result = await api("/payments/dummy/" + jobId, { method: "POST", token })
        setCreating(false)
        if (result?.status === "held" || result?.status === "paid") {
            setPayment(result)
            setNotice(t("payments.notice.testPaid"))
            await loadHistory()
            await loadWallet()
            return
        }
        setError(result?.msg || t("payments.error.testPay"))
    }

    // Totals for the overview strip.
    const totals = useMemo(() => {
        const held = payments.filter((item) => ["held", "paid"].includes(item.status)).reduce((sum, item) => sum + Number(item.amount || 0), 0)
        const received = (wallet.transactions || []).filter((tx) => tx.type === "payment_release").reduce((sum, tx) => sum + Number(tx.amount || 0), 0)
        const spent = (wallet.transactions || []).filter((tx) => tx.type === "payment_hold").reduce((sum, tx) => sum + Math.abs(Number(tx.amount || 0)), 0)
        return { held, received, spent }
    }, [payments, wallet.transactions])

    if (loading) {
        return (
            <AppLayout title={t("payments.title")} subtitle={t("payments.loading")}>
                <div className="pay-skeleton">
                    <span className="skeleton" />
                    <span className="skeleton" />
                    <span className="skeleton" />
                </div>
            </AppLayout>
        )
    }

    // ---------- one job's payment ----------
    if (jobId) {
        const status = payment?.status || "pending"
        const info = statusInfo(status)
        const amount = Number(payment?.amount || 0)
        // The server sends commission figures while the payment is pending; never guess a rate.
        const hasCommission = payment?.commission_percent != null
        const percent = Number(payment?.commission_percent ?? 0)
        const commission = Number(payment?.commission_amount ?? (amount * percent) / 100)
        const workerGets = Number(payment?.worker_amount ?? amount - commission)
        const balance = Number(wallet.balance || 0)
        const shortBy = amount - balance
        const canPay = ["pending", "failed"].includes(status) && Boolean(payment?.payment_uuid)
        const isTest = payment?.provider !== "click"

        return (
            <AppLayout title={t("payments.job.title")} subtitle={t("payments.job.subtitle")}>
                <div className="pay-job">
                    <section className="pay-card pay-main">
                        <header className="pay-head">
                            <div>
                                <span className="pay-kicker">{t("payments.job.number", { id: jobId })}</span>
                                <h2>{payment?.title || t("payments.job.fallbackTitle")}</h2>
                            </div>
                            <span className={`pay-status tone-${info.tone}`}>{info.label}</span>
                        </header>

                        <PaymentSteps status={status} />

                        {notice && <div className="notice ok">{notice}</div>}
                        {error && <div className="notice warn">{error}</div>}

                        {status === "released" ? (
                            <div className="pay-result done">
                                <span aria-hidden="true"><Icon name="check" size={20} /></span>
                                <div>
                                    <strong>{t("payments.result.released.title")}</strong>
                                    <p>{t("payments.result.released.text")}</p>
                                </div>
                            </div>
                        ) : status === "refunded" ? (
                            <div className="pay-result refund">
                                <span aria-hidden="true"><Icon name="undo" size={20} /></span>
                                <div>
                                    <strong>{t("payments.result.refunded.title")}</strong>
                                    <p>{t("payments.result.refunded.text")}</p>
                                </div>
                            </div>
                        ) : status === "held" || status === "paid" ? (
                            <div className="pay-result held">
                                <span aria-hidden="true"><Icon name="lock" size={20} /></span>
                                <div>
                                    <strong>{t("payments.result.held.title", { amount: formatMoney(amount) })}</strong>
                                    <p>{t("payments.result.held.text")}</p>
                                </div>
                            </div>
                        ) : null}

                        <dl className="pay-breakdown">
                            <div><dt>{t("payments.breakdown.amount")}</dt><dd>{amount ? formatMoney(amount) : "—"}</dd></div>
                            {hasCommission && <div><dt>{t("payments.breakdown.fee", { percent: formatPrice(percent) })}</dt><dd>− {amount ? formatMoney(commission) : "—"}</dd></div>}
                            {hasCommission && <div className="total"><dt>{t("payments.breakdown.workerGets")}</dt><dd>{amount ? formatMoney(workerGets) : "—"}</dd></div>}
                        </dl>
                        <p className="pay-fineprint">{t("payments.breakdown.fineprint")}</p>

                        {canPay && (
                            <div className="pay-actions">
                                {isTest && shortBy > 0 && (
                                    <div className="notice warn pay-short">
                                        {t("payments.job.shortBy", { amount: formatMoney(shortBy) })} <Link to="/profile">{t("payments.job.topUpNow")}</Link>.
                                    </div>
                                )}
                                {payment?.provider === "click" ? (
                                    <button className="btn btn-primary" disabled={creating} onClick={startPayment}>
                                        {creating ? t("payments.job.openingCheckout") : t("payments.job.payClick", { amount: formatMoney(amount) })}
                                    </button>
                                ) : (
                                    <button className="btn btn-primary" disabled={creating || shortBy > 0} onClick={dummyPay}>
                                        {creating ? t("payments.job.paying") : t("payments.job.payBalance", { amount: formatMoney(amount) })}
                                    </button>
                                )}
                                <button className="btn btn-secondary" onClick={() => navigate(`/jobs?job=${jobId}`)}>{t("payments.job.later")}</button>
                            </div>
                        )}
                        {!canPay && (
                            <div className="pay-actions">
                                <button className="btn btn-secondary" onClick={() => navigate(`/jobs?job=${jobId}`)}>{t("payments.job.openJob")}</button>
                                <Link className="btn btn-secondary" to="/payments">{t("payments.job.allPayments")}</Link>
                            </div>
                        )}
                    </section>

                    <aside className="pay-card pay-side">
                        <span className="pay-kicker">{isTest ? t("payments.balance.test") : t("payments.balance.real")}</span>
                        <strong className="pay-balance">{formatMoney(balance)}</strong>
                        <Link to="/profile" className="pay-link">{t("payments.topUp")}<Icon name="arrowRight" size={14} /></Link>
                        <div className="pay-how">
                            <h3>{t("payments.how.title")}</h3>
                            <ol>
                                <li>{t("payments.how.step1")}</li>
                                <li>{t("payments.how.step2")}</li>
                                <li>{t("payments.how.step3")}</li>
                                <li>{t("payments.how.step4")}</li>
                            </ol>
                        </div>
                    </aside>
                </div>
            </AppLayout>
        )
    }

    // ---------- overview ----------
    const transactions = wallet.transactions || []
    return (
        <AppLayout title={t("payments.title")} subtitle={t("payments.subtitle")}>
            {notice && <div className="notice warn" style={{ marginBottom: 16 }}>{notice}</div>}

            <section className="pay-hero">
                <div>
                    <span className="pay-hero-kicker">{t("payments.overview.balance")}</span>
                    <strong className="pay-hero-balance">{formatMoney(wallet.balance || 0)}</strong>
                    <Link to="/profile" className="btn btn-primary pay-hero-btn"><Icon name="plus" size={16} />{t("payments.topUp")}</Link>
                </div>
                <div className="pay-hero-stats">
                    <div><span>{t("payments.overview.held")}</span><strong>{formatMoney(totals.held)}</strong></div>
                    <div><span>{t("payments.overview.spent")}</span><strong>{formatMoney(totals.spent)}</strong></div>
                    <div><span>{t("payments.overview.received")}</span><strong>{formatMoney(totals.received)}</strong></div>
                </div>
            </section>

            <section className="pay-card">
                <div className="db-tabs pay-tabs" role="tablist" aria-label={t("payments.tabs.label")}>
                    <button type="button" role="tab" aria-selected={tab === "payments"} className={tab === "payments" ? "active" : ""} onClick={() => setTab("payments")}>
                        {t("payments.tabs.payments")} <span>{payments.length}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={tab === "wallet"} className={tab === "wallet" ? "active" : ""} onClick={() => setTab("wallet")}>
                        {t("payments.tabs.wallet")} <span>{transactions.length}</span>
                    </button>
                </div>

                {tab === "payments" ? (
                    payments.length ? (
                        <ul className="pay-list">
                            {payments.map((item) => {
                                const info = statusInfo(item.status)
                                return (
                                    <li key={item.payment_uuid}>
                                        <button type="button" className="pay-row" onClick={() => navigate("/payments/job/" + item.job_id)}>
                                            <span className={`pay-row-icon tone-${info.tone}`} aria-hidden="true">
                                                <Icon name={info.tone === "done" ? "check" : info.tone === "refund" ? "undo" : info.tone === "held" ? "lock" : "dot"} size={16} />
                                            </span>
                                            <span className="pay-row-main">
                                                <strong>{item.title || t("payments.job.number", { id: item.job_id })}</strong>
                                                <small>
                                                    {providerLabel(item.provider)}
                                                    {item.payee_username ? ` · @${item.payee_username}` : ""}
                                                    {" · "}{formatDate(item.paid_at || item.created_at)}
                                                </small>
                                            </span>
                                            <span className="pay-row-end">
                                                <strong>{formatMoney(item.amount, item.currency)}</strong>
                                                <span className={`pay-status small tone-${info.tone}`}>{info.label}</span>
                                            </span>
                                        </button>
                                    </li>
                                )
                            })}
                        </ul>
                    ) : (
                        <div className="db-mini-empty pay-empty">
                            <span aria-hidden="true"><Icon name="receipt" size={20} /></span>
                            <p>{t("payments.empty.payments")}</p>
                        </div>
                    )
                ) : transactions.length ? (
                    <ul className="db-tx pay-tx">
                        {transactions.map((tx, index) => {
                            const txInfo = describeTransaction(tx)
                            return (
                                <li key={`${tx.created_at}-${index}`}>
                                    <span className={`db-tx-icon ${txInfo.incoming ? "in" : "out"}`} aria-hidden="true"><Icon name={txInfo.icon} size={16} /></span>
                                    <span className="db-tx-text">
                                        <strong>{txInfo.label}</strong>
                                        <small>{tx.description || "—"} · {formatTimeAgo(tx.created_at)}</small>
                                    </span>
                                    <span className="pay-tx-end">
                                        <span className={`db-tx-amount ${txInfo.incoming ? "in" : "out"}`}>{txInfo.incoming ? "+" : "−"}{formatMoney(Math.abs(txInfo.amount))}</span>
                                        {tx.balance_after != null && <small>{t("payments.wallet.balanceAfter", { amount: formatMoney(tx.balance_after) })}</small>}
                                    </span>
                                </li>
                            )
                        })}
                    </ul>
                ) : (
                    <div className="db-mini-empty pay-empty">
                        <span aria-hidden="true"><Icon name="wallet" size={20} /></span>
                        <p>{t("payments.empty.wallet")}</p>
                        <Link to="/profile" className="db-link">{t("payments.topUp")}<Icon name="arrowRight" size={14} /></Link>
                    </div>
                )}
            </section>
        </AppLayout>
    )
}

function formatPrice(value) {
    const number = Number(value)
    return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : "—"
}
