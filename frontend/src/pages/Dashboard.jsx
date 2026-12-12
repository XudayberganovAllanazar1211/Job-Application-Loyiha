import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import JobCard from "../jobs/JobCard"
import ReportJobPanel from "../jobs/ReportJobPanel"
import { canReportJob } from "../jobs/jobReport"
import { formatMoney, formatTimeAgo } from "../jobs/jobFormat"
import { useConversations } from "../chat/useConversations"
import { Avatar } from "../chat/ConversationList"
import { formatListTime, messagePreview } from "../chat/chatUtils"
import { buildTodos, describeTransaction, gettingStarted, greeting, groupMyJobs, profileCompleteness, suggestedJobs, todayLabel } from "../dashboard/dashboardData"

const TABS = [
    { key: "all", label: "Barchasi" },
    { key: "posted", label: "E’lonlarim" },
    { key: "inProgress", label: "Jarayonda" },
    { key: "finished", label: "Yakunlangan" }
]
const EMPTY_TEXT = {
    all: ["Hali ishlaringiz yo‘q", "E’lon joylang yoki ochiq ishlarga taklif yuboring."],
    posted: ["Faol e’lonlaringiz yo‘q", "Yangi ish e’lon qiling — mutaxassislar takliflarini yuborishadi."],
    inProgress: ["Jarayondagi ish yo‘q", "Qabul qilingan va to‘lov kutilayotgan ishlar shu yerda ko‘rinadi."],
    finished: ["Yakunlangan ish yo‘q", "Tugallangan ishlar va baholar shu yerda saqlanadi."]
}
const TODO_LIMIT = 5
const JOBS_LIMIT = 5

function splitSkills(value) {
    return String(value || "").split(",").map((item) => item.trim()).filter(Boolean)
}

export default function Dashboard() {
    const navigate = useNavigate()
    const token = localStorage.getItem("token") || ""
    const [profile, setProfile] = useState(() => JSON.parse(localStorage.getItem("user") || "null"))
    const [jobs, setJobs] = useState([])
    const [loading, setLoading] = useState(true)
    const [notice, setNotice] = useState(null)
    const [tab, setTab] = useState("all")
    const [search, setSearch] = useState("")
    const [showAllTodos, setShowAllTodos] = useState(false)
    const [showAllJobs, setShowAllJobs] = useState(false)
    const [acceptingId, setAcceptingId] = useState(null)
    const [reportJobId, setReportJobId] = useState(null)
    const [wallet, setWallet] = useState({ loaded: false, transactions: [] })
    const conversations = useConversations(token)

    const load = useCallback(async () => {
        const [jobResult, profileResult, walletResult] = await Promise.all([api("/jobs", { token }), api("/profile", { token }), api("/wallet", { token })])
        setWallet({ loaded: true, transactions: Array.isArray(walletResult?.transactions) ? walletResult.transactions : [] })
        if (Array.isArray(jobResult)) setJobs(jobResult)
        else setNotice({ tone: "warn", text: jobResult?.msg || "Ma’lumotlarni yuklab bo‘lmadi." })
        if (profileResult?.id) {
            setProfile(profileResult)
            localStorage.setItem("user", JSON.stringify(profileResult))
        }
        setLoading(false)
    }, [token])

    useEffect(() => {
        const first = async () => {
            await load()
        }
        first()
    }, [load])

    const userId = String(profile?.id ?? "")
    const skillsKey = Array.isArray(profile?.skills) ? profile.skills.join(",") : String(profile?.skills || "")
    const skills = splitSkills(skillsKey)
    const groups = useMemo(() => groupMyJobs(jobs, userId), [jobs, userId])
    const todos = useMemo(() => buildTodos(jobs, userId, conversations.items), [jobs, userId, conversations.items])
    const suggestions = useMemo(() => suggestedJobs(jobs, userId, splitSkills(skillsKey)), [jobs, userId, skillsKey])
    const completeness = profileCompleteness(profile)
    const fullName = `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || profile?.username || "Profil"
    const firstName = profile?.first_name || profile?.username || "do‘stim"
    const rating = Number(profile?.avg_rating ?? profile?.average_rating ?? 0)
    const steps = gettingStarted(jobs, userId, completeness.percent)
    const stepsDone = steps.filter((step) => step.done).length

    const tabJobs = useMemo(() => {
        const list = groups[tab] || []
        const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
        return list.filter((job) => {
            const text = `${job.title || ""} ${job.description || ""} ${job.location || ""} ${job.service_name || ""}`.toLowerCase()
            return words.every((word) => text.includes(word))
        })
    }, [groups, tab, search])
    const visibleJobs = showAllJobs ? tabJobs : tabJobs.slice(0, JOBS_LIMIT)
    const visibleTodos = showAllTodos ? todos : todos.slice(0, TODO_LIMIT)

    const quickAccept = async (job) => {
        const confirmed = window.confirm(`“${job.title}” ishini ${formatMoney(job.price, job.currency)} narxida darhol qabul qilasizmi? Shundan so‘ng ish egasi to‘lov qiladi.`)
        if (!confirmed) return
        setAcceptingId(job.id)
        const result = await api("/accept_job", { method: "POST", body: { job_id: job.id }, token })
        setAcceptingId(null)
        const ok = result?.msg === "ok"
        setNotice({ tone: ok ? "ok" : "warn", text: ok ? "Ish qabul qilindi. Ish egasining to‘lovi kutilmoqda." : result?.msg || "Ishni qabul qilib bo‘lmadi." })
        await load()
    }

    const openJob = (job) => navigate(`/jobs?job=${job.id}`)
    const toggleReport = (job) => setReportJobId((current) => (current === job.id ? null : job.id))
    const reportDone = (tone, text) => {
        setNotice({ tone, text })
        if (tone === "ok") setReportJobId(null)
    }
    const showTab = (key) => {
        setTab(key)
        setShowAllJobs(false)
    }

    return (
        <AppLayout title={`${greeting(new Date().getHours())}, ${firstName}!`} subtitle={todayLabel()} hideHeader>
            <section className="db-hero">
                <div className="db-hero-main">
                    <span className="db-hero-date">{todayLabel()}</span>
                    <h1 className="db-hero-title">{greeting(new Date().getHours())}, {firstName}!</h1>
                    <p className="db-hero-text">
                        {loading
                            ? "Ma’lumotlaringiz yuklanmoqda..."
                            : todos.length
                                ? `${todos.length} ta ish e’tiboringizni kutmoqda — quyida ko‘ring.`
                                : "Bugun hammasi joyida. Yangi imkoniyatlarni ko‘rib chiqing yoki ish e’lon qiling."}
                    </p>
                    <div className="db-hero-actions">
                        <Link to="/create" className="db-hero-btn primary">＋ Ish e’lon qilish</Link>
                        <Link to="/jobs" className="db-hero-btn">Ish topish →</Link>
                    </div>
                </div>
                <div className="db-hero-metrics">
                    <Link to="/payments" className="db-metric">
                        <span>Hamyon</span>
                        <strong>{formatMoney(profile?.balance ?? 0)}</strong>
                    </Link>
                    <button type="button" className="db-metric" onClick={() => { showTab("inProgress"); document.getElementById("db-my-jobs")?.scrollIntoView({ behavior: "smooth", block: "start" }) }}>
                        <span>Jarayonda</span>
                        <strong>{loading ? "…" : `${groups.inProgress.length} ta ish`}</strong>
                    </button>
                    <Link to="/profile" className="db-metric">
                        <span>Reyting</span>
                        <strong>{rating ? `${rating.toFixed(1)} ★` : "Hali yo‘q"}</strong>
                    </Link>
                </div>
            </section>

            {notice && (
                <div className={`notice ${notice.tone} db-notice`} role="status">
                    <span>{notice.text}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Yopish">×</button>
                </div>
            )}

            <div className="db-grid">
                <div className="db-main">
                    <section className="db-card">
                        <header className="db-card-head">
                            <h2>Sizdan kutilmoqda</h2>
                            {todos.length > 0 && <span className="jobs-count-pill">{todos.length}</span>}
                        </header>
                        {loading ? (
                            <div className="db-skeleton-list">{[0, 1, 2].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : todos.length === 0 ? (
                            <div className="db-allclear">
                                <span aria-hidden="true">✓</span>
                                <strong>Hammasi joyida — hozircha hech narsa kutilmayapti.</strong>
                            </div>
                        ) : (
                            <>
                                <ul className="db-todos">
                                    {visibleTodos.map((todo) => (
                                        <li key={todo.key} className={`db-todo tone-${todo.tone}`}>
                                            <span className="db-todo-icon" aria-hidden="true">{todo.icon}</span>
                                            <span className="db-todo-text">
                                                <strong>{todo.text}</strong>
                                                {todo.hint && <small>{todo.hint}</small>}
                                            </span>
                                            <Link className="db-todo-action" to={todo.to}>{todo.action} →</Link>
                                        </li>
                                    ))}
                                </ul>
                                {todos.length > TODO_LIMIT && (
                                    <button type="button" className="db-more" onClick={() => setShowAllTodos((value) => !value)}>
                                        {showAllTodos ? "Kamroq ko‘rsatish" : `Yana ${todos.length - TODO_LIMIT} ta`}
                                    </button>
                                )}
                            </>
                        )}
                    </section>

                    <section className="db-card" id="db-my-jobs">
                        <header className="db-card-head">
                            <h2>Mening ishlarim</h2>
                            {groups.all.length > JOBS_LIMIT && <input
                                className="input db-search"
                                type="search"
                                placeholder="Ishlarim ichidan qidirish"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                aria-label="Ishlarim ichidan qidirish"
                            />}
                        </header>
                        <div className="db-tabs" role="tablist" aria-label="Ishlar guruhi">
                            {TABS.map((item) => (
                                <button
                                    type="button"
                                    role="tab"
                                    key={item.key}
                                    aria-selected={tab === item.key}
                                    className={tab === item.key ? "active" : ""}
                                    onClick={() => showTab(item.key)}
                                >
                                    {item.label} <span>{groups[item.key].length}</span>
                                </button>
                            ))}
                        </div>
                        {loading ? (
                            <div className="db-skeleton-list tall">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : visibleJobs.length ? (
                            <>
                                <div className="jc-grid list db-jobs">
                                    {visibleJobs.map((job) => {
                                        const reportable = canReportJob(job, userId)
                                        const reportOpen = reportJobId === job.id
                                        return (
                                            <Fragment key={job.id}>
                                                <JobCard
                                                    job={job}
                                                    layout="list"
                                                    isMine={String(job.user_id) === userId}
                                                    onSelect={openJob}
                                                    onReport={reportable ? toggleReport : undefined}
                                                    reportOpen={reportOpen}
                                                />
                                                {reportable && reportOpen && (
                                                    <ReportJobPanel
                                                        job={job}
                                                        userId={userId}
                                                        token={token}
                                                        className="db-report"
                                                        onDone={reportDone}
                                                        onCancel={() => setReportJobId(null)}
                                                    />
                                                )}
                                            </Fragment>
                                        )
                                    })}
                                </div>
                                {tabJobs.length > JOBS_LIMIT && (
                                    <button type="button" className="db-more" onClick={() => setShowAllJobs((value) => !value)}>
                                        {showAllJobs ? "Kamroq ko‘rsatish" : `Yana ${tabJobs.length - JOBS_LIMIT} ta ish`}
                                    </button>
                                )}
                            </>
                        ) : (
                            <div className="db-empty">
                                <strong>{search.trim() ? "Hech narsa topilmadi" : EMPTY_TEXT[tab][0]}</strong>
                                <span>{search.trim() ? "Boshqa so‘z bilan qidirib ko‘ring." : EMPTY_TEXT[tab][1]}</span>
                                {!search.trim() && (tab === "posted" || tab === "all") && <Link className="btn btn-primary" to="/create">Ish e’lon qilish</Link>}
                                {!search.trim() && tab === "inProgress" && <Link className="btn btn-secondary" to="/jobs">Ochiq ishlarni ko‘rish</Link>}
                            </div>
                        )}
                    </section>

                    <section className="db-card">
                        <header className="db-card-head compact">
                            <h2>So‘nggi to‘lovlar</h2>
                            <Link to="/payments" className="db-link">Hammasi</Link>
                        </header>
                        {!wallet.loaded ? (
                            <div className="db-skeleton-list">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : wallet.transactions.length ? (
                            <ul className="db-tx">
                                {wallet.transactions.slice(0, 5).map((tx, index) => {
                                    const info = describeTransaction(tx)
                                    return (
                                        <li key={`${tx.created_at}-${index}`}>
                                            <span className={`db-tx-icon ${info.incoming ? "in" : "out"}`} aria-hidden="true">{info.icon}</span>
                                            <span className="db-tx-text">
                                                <strong>{info.label}</strong>
                                                <small>{tx.description || "—"} · {formatTimeAgo(tx.created_at)}</small>
                                            </span>
                                            <span className={`db-tx-amount ${info.incoming ? "in" : "out"}`}>
                                                {info.incoming ? "+" : "−"}{formatMoney(Math.abs(info.amount))}
                                            </span>
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : (
                            <div className="db-mini-empty">
                                <span aria-hidden="true">👛</span>
                                <p>Hali to‘lovlar yo‘q. Hamyonni to‘ldirsangiz yoki ish haqi tushsa, shu yerda ko‘rinadi.</p>
                                <Link to="/payments" className="db-link">Hamyonni to‘ldirish →</Link>
                            </div>
                        )}
                    </section>
                </div>

                <aside className="db-side">
                    <section className="db-card db-profile">
                        <Link to="/profile" className="db-profile-head">
                            <Avatar url={profile?.avatar_url} name={fullName} />
                            <span className="db-profile-name">
                                <strong>{fullName}</strong>
                                <small>@{profile?.username || "—"} · profilni ko‘rish</small>
                            </span>
                            <span className="db-profile-go" aria-hidden="true">›</span>
                        </Link>
                        {completeness.percent < 100 && (
                            <Link to="/profile" className="db-profile-meter" title={`Qo‘shing: ${completeness.missing.map((item) => item.label).join(", ")}`}>
                                <span className="db-profile-meter-top">
                                    <span>Profilni to‘ldiring</span>
                                    <strong>{completeness.percent}%</strong>
                                </span>
                                <span className="cj-progress" role="progressbar" aria-valuenow={completeness.percent} aria-valuemin={0} aria-valuemax={100}>
                                    <span style={{ width: `${completeness.percent}%` }} />
                                </span>
                            </Link>
                        )}
                    </section>

                    {stepsDone < steps.length && (
                        <section className="db-card db-steps">
                            <header className="db-card-head compact">
                                <h2>Boshlash</h2>
                                <span className="db-steps-count">{stepsDone}/{steps.length}</span>
                            </header>
                            <div className="cj-progress"><span style={{ width: `${(stepsDone / steps.length) * 100}%` }} /></div>
                            <ul className="db-steps-list">
                                {steps.map((step) => (
                                    <li key={step.key} className={step.done ? "done" : ""}>
                                        <span className="db-step-check" aria-hidden="true">{step.done ? "✓" : ""}</span>
                                        {step.done ? (
                                            <span className="db-step-text"><strong>{step.label}</strong></span>
                                        ) : (
                                            <Link to={step.to} className="db-step-text">
                                                <strong>{step.label}</strong>
                                                <small>{step.hint}</small>
                                            </Link>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section className="db-card">
                        <header className="db-card-head compact">
                            <h2>So‘nggi suhbatlar</h2>
                            <Link to="/conversations" className="db-link">Barchasi</Link>
                        </header>
                        {conversations.loading && !conversations.items.length ? (
                            <div className="db-skeleton-list">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : conversations.items.length ? (
                            <div className="db-convos">
                                {conversations.items.slice(0, 4).map((item) => {
                                    const name = item.other_name || (item.other_username ? `@${item.other_username}` : "Foydalanuvchi")
                                    const unread = Number(item.unread || 0)
                                    return (
                                        <Link key={item.job_id} to={`/chat/${item.job_id}`} className={`db-convo ${unread ? "unread" : ""}`}>
                                            <Avatar url={item.other_avatar_url} name={name} size="sm" />
                                            <span className="db-convo-body">
                                                <span className="db-convo-top"><strong>{name}</strong><time>{formatListTime(item.sent_at)}</time></span>
                                                <span className="db-convo-preview">{messagePreview(item, userId)}</span>
                                            </span>
                                            {unread > 0 && <b className="msgr-count">{unread}</b>}
                                        </Link>
                                    )
                                })}
                            </div>
                        ) : (
                            <div className="db-mini-empty">
                                <span aria-hidden="true">💬</span>
                                <p>Ish qabul qilingach, buyurtmachi va bajaruvchi shu yerda yozishadi.</p>
                            </div>
                        )}
                    </section>

                    <section className="db-card">
                        <header className="db-card-head compact">
                            <h2>{skills.length ? "Sizga mos ishlar" : "Yangi ishlar"}</h2>
                            <Link to="/jobs" className="db-link">Barchasi</Link>
                        </header>
                        {loading ? (
                            <div className="db-skeleton-list">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : suggestions.length ? (
                            <div className="db-suggest">
                                {suggestions.map(({ job, score }) => (
                                    <div key={job.id} className="db-suggest-item">
                                        <button type="button" className="db-suggest-open" onClick={() => openJob(job)}>
                                            <span className="db-suggest-title">{job.title}</span>
                                            <span className="db-suggest-meta">
                                                {score > 0 && <em>★ mos · </em>}
                                                {formatMoney(job.price, job.currency)}{job.location ? ` · ${job.location}` : ""} · {formatTimeAgo(job.created_at)}
                                            </span>
                                        </button>
                                        <button type="button" className="db-suggest-accept" disabled={acceptingId === job.id} onClick={() => quickAccept(job)} title="Taklifsiz, e’lon narxida darhol qabul qilish">
                                            {acceptingId === job.id ? "..." : "Qabul qilish"}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="db-mini-empty">
                                <span aria-hidden="true">🔎</span>
                                <p>Hozircha boshqalardan ochiq e’lon yo‘q.{skills.length ? "" : " Profilga ko‘nikmalar qo‘shsangiz, mos ishlarni shu yerda ko‘rsatamiz."}</p>
                                <Link to="/jobs" className="db-link">Ishlar sahifasi →</Link>
                            </div>
                        )}
                    </section>
                </aside>
            </div>
        </AppLayout>
    )
}
