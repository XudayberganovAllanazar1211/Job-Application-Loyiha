import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { formatDate, formatMoney, formatTimeAgo } from "../jobs/jobFormat"
import { describeTransaction } from "../dashboard/dashboardData"

const STATUS = {
    pending: { label: "To‘lov kutilmoqda", tone: "pending" },
    paid: { label: "To‘langan", tone: "held" },
    held: { label: "Escrowda saqlanmoqda", tone: "held" },
    released: { label: "Bajaruvchiga o‘tkazildi", tone: "done" },
    refunded: { label: "Qaytarilgan", tone: "refund" },
    failed: { label: "Xatolik", tone: "error" }
}

function statusInfo(status) {
    return STATUS[status] || { label: status || "—", tone: "pending" }
}

const PROVIDERS = { dummy: "Test balans", click: "Click", payme: "Payme", wallet: "Hamyon" }

// Escrow progress for one job payment: paid -> held -> released.
function PaymentSteps({ status }) {
    const reached = { pending: 0, failed: 0, paid: 2, held: 2, refunded: 2, released: 4 }[status] ?? 0
    const steps = ["To‘lov", "Escrowda", "Ish yakunlandi", "Bajaruvchiga"]
    return (
        <ol className="pay-steps" aria-label="To‘lov bosqichlari">
            {steps.map((label, index) => (
                <li key={label} className={index < reached ? "done" : index === reached ? "current" : ""}>
                    <span className="pay-step-dot" aria-hidden="true">{index < reached ? "✓" : index + 1}</span>
                    <span>{label}</span>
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
                        state: { notice: "Bu to‘lov mavjud emas yoki sizga tegishli emas." }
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
                        setError(result?.msg || "To‘lovni yaratib bo‘lmadi.")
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
                    state: { notice: "Bu to‘lov mavjud emas yoki sizga tegishli emas." }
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
            setNotice("Bu ish uchun to‘lov allaqachon amalga oshirilgan.")
            return
        }
        setError(result?.msg || "To‘lovni yaratib bo‘lmadi.")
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
            setNotice("To‘lov qabul qilindi va escrowda saqlanmoqda.")
            await loadHistory()
            await loadWallet()
            return
        }
        setError(result?.msg || "Test to‘lovini amalga oshirib bo‘lmadi.")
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
            <AppLayout title="To‘lovlar" subtitle="To‘lov ma’lumotlari yuklanmoqda.">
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
            <AppLayout title="Ish uchun to‘lov" subtitle="Pul ish yakunlanguncha FinJob escrowida xavfsiz saqlanadi.">
                <div className="pay-job">
                    <section className="pay-card pay-main">
                        <header className="pay-head">
                            <div>
                                <span className="pay-kicker">Ish #{jobId}</span>
                                <h2>{payment?.title || "To‘lovni tasdiqlash"}</h2>
                            </div>
                            <span className={`pay-status tone-${info.tone}`}>{info.label}</span>
                        </header>

                        <PaymentSteps status={status} />

                        {notice && <div className="notice ok">{notice}</div>}
                        {error && <div className="notice warn">{error}</div>}

                        {status === "released" ? (
                            <div className="pay-result done">
                                <span aria-hidden="true">✓</span>
                                <div>
                                    <strong>To‘lov bajaruvchiga o‘tkazildi</strong>
                                    <p>Ish ikki tomon tasdig‘i bilan yakunlangan.</p>
                                </div>
                            </div>
                        ) : status === "refunded" ? (
                            <div className="pay-result refund">
                                <span aria-hidden="true">↩</span>
                                <div>
                                    <strong>To‘lov qaytarilgan</strong>
                                    <p>Administrator qarori bilan mablag‘ balansingizga qaytarildi.</p>
                                </div>
                            </div>
                        ) : status === "held" || status === "paid" ? (
                            <div className="pay-result held">
                                <span aria-hidden="true">🔒</span>
                                <div>
                                    <strong>{formatMoney(amount)} escrowda saqlanmoqda</strong>
                                    <p>Ikki tomon ishni «Yakunlash» bilan tasdiqlagach, pul bajaruvchiga o‘tadi. Bajaruvchi almashtirilsa ham to‘lov saqlanadi.</p>
                                </div>
                            </div>
                        ) : null}

                        <dl className="pay-breakdown">
                            <div><dt>Ish summasi</dt><dd>{amount ? formatMoney(amount) : "—"}</dd></div>
                            {hasCommission && <div><dt>Platforma komissiyasi ({formatPrice(percent)}%)</dt><dd>− {amount ? formatMoney(commission) : "—"}</dd></div>}
                            {hasCommission && <div className="total"><dt>Bajaruvchiga o‘tadi</dt><dd>{amount ? formatMoney(workerGets) : "—"}</dd></div>}
                        </dl>
                        <p className="pay-fineprint">Platforma komissiyasi to‘lov ustiga qo‘shilmaydi — ish yakunlanganda summadan ushlab qolinadi. Karta ma’lumotlari FinJob serverida saqlanmaydi.</p>

                        {canPay && (
                            <div className="pay-actions">
                                {isTest && shortBy > 0 && (
                                    <div className="notice warn pay-short">
                                        Balansingizda {formatMoney(shortBy)} yetishmayapti. <Link to="/profile">Hamyonni to‘ldiring</Link>.
                                    </div>
                                )}
                                {payment?.provider === "click" ? (
                                    <button className="btn btn-primary" disabled={creating} onClick={startPayment}>
                                        {creating ? "To‘lov sahifasi ochilmoqda..." : `Click orqali ${formatMoney(amount)} to‘lash`}
                                    </button>
                                ) : (
                                    <button className="btn btn-primary" disabled={creating || shortBy > 0} onClick={dummyPay}>
                                        {creating ? "To‘lanmoqda..." : `Balansdan ${formatMoney(amount)} to‘lash`}
                                    </button>
                                )}
                                <button className="btn btn-secondary" onClick={() => navigate(`/jobs?job=${jobId}`)}>Keyinroq</button>
                            </div>
                        )}
                        {!canPay && (
                            <div className="pay-actions">
                                <button className="btn btn-secondary" onClick={() => navigate(`/jobs?job=${jobId}`)}>Ishni ochish</button>
                                <Link className="btn btn-secondary" to="/payments">Barcha to‘lovlar</Link>
                            </div>
                        )}
                    </section>

                    <aside className="pay-card pay-side">
                        <span className="pay-kicker">{isTest ? "Test balansingiz" : "Balansingiz"}</span>
                        <strong className="pay-balance">{formatMoney(balance)}</strong>
                        <Link to="/profile" className="pay-link">Hamyonni to‘ldirish →</Link>
                        <div className="pay-how">
                            <h3>Escrow qanday ishlaydi?</h3>
                            <ol>
                                <li>Siz to‘lovni amalga oshirasiz — pul FinJob’da saqlanadi.</li>
                                <li>Bajaruvchi ishni bajaradi, siz natijani tekshirasiz.</li>
                                <li>Ikkala tomon «Yakunlash»ni bosgach, pul bajaruvchiga o‘tadi.</li>
                                <li>Muammo bo‘lsa — shikoyat yuboring, administrator ko‘rib chiqadi.</li>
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
        <AppLayout title="To‘lovlar" subtitle="Hamyoningiz, escrow to‘lovlari va barcha harakatlar bir joyda.">
            {notice && <div className="notice warn" style={{ marginBottom: 16 }}>{notice}</div>}

            <section className="pay-hero">
                <div>
                    <span className="pay-hero-kicker">Hamyon balansi</span>
                    <strong className="pay-hero-balance">{formatMoney(wallet.balance || 0)}</strong>
                    <Link to="/profile" className="pay-hero-btn">＋ Hamyonni to‘ldirish</Link>
                </div>
                <div className="pay-hero-stats">
                    <div><span>Escrowda</span><strong>{formatMoney(totals.held)}</strong></div>
                    <div><span>Ishlarga to‘langan</span><strong>{formatMoney(totals.spent)}</strong></div>
                    <div><span>Ish haqi olingan</span><strong>{formatMoney(totals.received)}</strong></div>
                </div>
            </section>

            <section className="pay-card">
                <div className="db-tabs pay-tabs" role="tablist" aria-label="To‘lovlar bo‘limi">
                    <button type="button" role="tab" aria-selected={tab === "payments"} className={tab === "payments" ? "active" : ""} onClick={() => setTab("payments")}>
                        Ish to‘lovlari <span>{payments.length}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={tab === "wallet"} className={tab === "wallet" ? "active" : ""} onClick={() => setTab("wallet")}>
                        Hamyon tarixi <span>{transactions.length}</span>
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
                                                {info.tone === "done" ? "✓" : info.tone === "refund" ? "↩" : info.tone === "held" ? "🔒" : "•"}
                                            </span>
                                            <span className="pay-row-main">
                                                <strong>{item.title || `Ish #${item.job_id}`}</strong>
                                                <small>
                                                    {PROVIDERS[item.provider] || item.provider}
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
                            <span aria-hidden="true">🧾</span>
                            <p>Hozircha ish to‘lovlari yo‘q. Ish qabul qilingach, to‘lov shu yerda ko‘rinadi.</p>
                        </div>
                    )
                ) : transactions.length ? (
                    <ul className="db-tx pay-tx">
                        {transactions.map((tx, index) => {
                            const txInfo = describeTransaction(tx)
                            return (
                                <li key={`${tx.created_at}-${index}`}>
                                    <span className={`db-tx-icon ${txInfo.incoming ? "in" : "out"}`} aria-hidden="true">{txInfo.icon}</span>
                                    <span className="db-tx-text">
                                        <strong>{txInfo.label}</strong>
                                        <small>{tx.description || "—"} · {formatTimeAgo(tx.created_at)}</small>
                                    </span>
                                    <span className="pay-tx-end">
                                        <span className={`db-tx-amount ${txInfo.incoming ? "in" : "out"}`}>{txInfo.incoming ? "+" : "−"}{formatMoney(Math.abs(txInfo.amount))}</span>
                                        {tx.balance_after != null && <small>qoldiq: {formatMoney(tx.balance_after)}</small>}
                                    </span>
                                </li>
                            )
                        })}
                    </ul>
                ) : (
                    <div className="db-mini-empty pay-empty">
                        <span aria-hidden="true">👛</span>
                        <p>Hamyonda hali harakat yo‘q.</p>
                        <Link to="/profile" className="db-link">Hamyonni to‘ldirish →</Link>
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
