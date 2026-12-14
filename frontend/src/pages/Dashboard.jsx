import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import JobCard from "../jobs/JobCard"
import ReportJobPanel from "../jobs/ReportJobPanel"
import { canReportJob } from "../jobs/jobReport"
import { formatMoney, formatTimeAgo } from "../jobs/jobFormat"
import { useConversations } from "../chat/useConversations"
import { Avatar } from "../chat/ConversationList"
import { formatListTime, messagePreview } from "../chat/chatUtils"
import { buildTodos, describeTransaction, gettingStarted, greeting, groupMyJobs, profileCompleteness, suggestedJobs, todayLabel } from "../dashboard/dashboardData"
import { t } from "../i18n/index.js"

// Keys only: t() runs during render, so the labels follow the chosen language.
const TABS = [
    { key: "all", labelKey: "dashboard.tabs.all" },
    { key: "posted", labelKey: "dashboard.tabs.posted" },
    { key: "inProgress", labelKey: "dashboard.tabs.inProgress" },
    { key: "finished", labelKey: "dashboard.tabs.finished" }
]
const EMPTY_TEXT = {
    all: ["dashboard.empty.all.title", "dashboard.empty.all.text"],
    posted: ["dashboard.empty.posted.title", "dashboard.empty.posted.text"],
    inProgress: ["dashboard.empty.inProgress.title", "dashboard.empty.inProgress.text"],
    finished: ["dashboard.empty.finished.title", "dashboard.empty.finished.text"]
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
        else setNotice({ tone: "warn", text: jobResult?.msg || t("dashboard.notice.loadFailed") })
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
    const fullName = `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || profile?.username || t("dashboard.profile.fallbackName")
    const firstName = profile?.first_name || profile?.username || t("dashboard.hero.friend")
    const heroTitle = t("dashboard.hero.title", { greeting: greeting(new Date().getHours()), name: firstName })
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
        const confirmed = window.confirm(t("dashboard.accept.confirm", { title: job.title, price: formatMoney(job.price, job.currency) }))
        if (!confirmed) return
        setAcceptingId(job.id)
        const result = await api("/accept_job", { method: "POST", body: { job_id: job.id }, token })
        setAcceptingId(null)
        const ok = result?.msg === "ok"
        setNotice({ tone: ok ? "ok" : "warn", text: ok ? t("dashboard.accept.done") : result?.msg || t("dashboard.accept.failed") })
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
        <AppLayout title={heroTitle} subtitle={todayLabel()} hideHeader>
            <section className="db-hero">
                <div className="db-hero-main">
                    <h1 className="db-hero-title">{heroTitle}</h1>
                    <p className="db-hero-text">
                        <span className="db-hero-date">{todayLabel()}</span>
                        {loading
                            ? t("dashboard.hero.loading")
                            : todos.length
                                ? t("dashboard.hero.todoCount", { count: todos.length })
                                : t("dashboard.hero.allClear")}
                    </p>
                    <div className="db-hero-actions">
                        <Link to="/create" className="btn btn-primary"><Icon name="plus" size={16} />{t("dashboard.action.postJob")}</Link>
                        <Link to="/jobs" className="btn btn-secondary">{t("dashboard.action.findJob")}<Icon name="arrowRight" size={16} /></Link>
                    </div>
                </div>
                <div className="db-hero-metrics">
                    <Link to="/payments" className="db-metric">
                        <span>{t("dashboard.metric.wallet")}</span>
                        <strong>{formatMoney(profile?.balance ?? 0)}</strong>
                    </Link>
                    <button type="button" className="db-metric" onClick={() => { showTab("inProgress"); document.getElementById("db-my-jobs")?.scrollIntoView({ behavior: "smooth", block: "start" }) }}>
                        <span>{t("dashboard.metric.inProgress")}</span>
                        <strong>{loading ? "…" : t("dashboard.metric.jobCount", { count: groups.inProgress.length })}</strong>
                    </button>
                    <Link to="/profile" className="db-metric">
                        <span>{t("dashboard.metric.rating")}</span>
                        <strong>{rating ? <>{rating.toFixed(1)}<Icon name="star" size={15} filled className="db-metric-star" /></> : t("dashboard.metric.noRating")}</strong>
                    </Link>
                </div>
            </section>

            {notice && (
                <div className={`notice ${notice.tone} db-notice`} role="status">
                    <span>{notice.text}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label={t("dashboard.close")}><Icon name="x" size={16} /></button>
                </div>
            )}

            <div className="db-grid">
                <div className="db-main">
                    <section className="db-card">
                        <header className="db-card-head">
                            <h2>{t("dashboard.todos.title")}</h2>
                            {todos.length > 0 && <span className="jobs-count-pill">{todos.length}</span>}
                        </header>
                        {loading ? (
                            <div className="db-skeleton-list">{[0, 1, 2].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : todos.length === 0 ? (
                            <div className="db-allclear">
                                <Icon name="check" size={18} />
                                <strong>{t("dashboard.todos.empty")}</strong>
                            </div>
                        ) : (
                            <>
                                <ul className="db-todos">
                                    {visibleTodos.map((todo) => (
                                        <li key={todo.key} className={`db-todo tone-${todo.tone}`}>
                                            <span className="db-todo-icon" aria-hidden="true"><Icon name={todo.icon} size={17} /></span>
                                            <span className="db-todo-text">
                                                <strong>{todo.text}</strong>
                                                {todo.hint && <small>{todo.hint}</small>}
                                            </span>
                                            <Link className="db-todo-action" to={todo.to}>{todo.action}<Icon name="arrowRight" size={14} /></Link>
                                        </li>
                                    ))}
                                </ul>
                                {todos.length > TODO_LIMIT && (
                                    <button type="button" className="db-more" onClick={() => setShowAllTodos((value) => !value)}>
                                        {showAllTodos ? t("dashboard.showLess") : t("dashboard.todos.more", { count: todos.length - TODO_LIMIT })}
                                    </button>
                                )}
                            </>
                        )}
                    </section>

                    <section className="db-card" id="db-my-jobs">
                        <header className="db-card-head">
                            <h2>{t("dashboard.myJobs.title")}</h2>
                            {groups.all.length > JOBS_LIMIT && <input
                                className="input db-search"
                                type="search"
                                placeholder={t("dashboard.myJobs.search")}
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                aria-label={t("dashboard.myJobs.search")}
                            />}
                        </header>
                        <div className="db-tabs" role="tablist" aria-label={t("dashboard.myJobs.tabs")}>
                            {TABS.map((item) => (
                                <button
                                    type="button"
                                    role="tab"
                                    key={item.key}
                                    aria-selected={tab === item.key}
                                    className={tab === item.key ? "active" : ""}
                                    onClick={() => showTab(item.key)}
                                >
                                    {t(item.labelKey)} <span>{groups[item.key].length}</span>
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
                                        {showAllJobs ? t("dashboard.showLess") : t("dashboard.myJobs.more", { count: tabJobs.length - JOBS_LIMIT })}
                                    </button>
                                )}
                            </>
                        ) : (
                            <div className="db-empty">
                                <strong>{search.trim() ? t("dashboard.myJobs.notFound") : t(EMPTY_TEXT[tab][0])}</strong>
                                <span>{search.trim() ? t("dashboard.myJobs.notFoundHint") : t(EMPTY_TEXT[tab][1])}</span>
                                {!search.trim() && (tab === "posted" || tab === "all") && <Link className="btn btn-primary" to="/create">{t("dashboard.action.postJob")}</Link>}
                                {!search.trim() && tab === "inProgress" && <Link className="btn btn-secondary" to="/jobs">{t("dashboard.action.browseOpen")}</Link>}
                            </div>
                        )}
                    </section>

                    <section className="db-card">
                        <header className="db-card-head compact">
                            <h2>{t("dashboard.payments.title")}</h2>
                            <Link to="/payments" className="db-link">{t("dashboard.seeAll")}</Link>
                        </header>
                        {!wallet.loaded ? (
                            <div className="db-skeleton-list">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : wallet.transactions.length ? (
                            <ul className="db-tx">
                                {wallet.transactions.slice(0, 5).map((tx, index) => {
                                    const info = describeTransaction(tx)
                                    return (
                                        <li key={`${tx.created_at}-${index}`}>
                                            <span className={`db-tx-icon ${info.incoming ? "in" : "out"}`} aria-hidden="true"><Icon name={info.icon} size={16} /></span>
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
                                <span aria-hidden="true"><Icon name="wallet" size={20} /></span>
                                <p>{t("dashboard.payments.empty")}</p>
                                <Link to="/payments" className="db-link">{t("dashboard.action.topUp")}<Icon name="arrowRight" size={14} /></Link>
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
                                <small>@{profile?.username || "—"} · {t("dashboard.profile.view")}</small>
                            </span>
                            <span className="db-profile-go" aria-hidden="true"><Icon name="chevronRight" size={18} /></span>
                        </Link>
                        {completeness.percent < 100 && (
                            <Link to="/profile" className="db-profile-meter" title={t("dashboard.profile.missing", { items: completeness.missing.map((item) => item.label).join(", ") })}>
                                <span className="db-profile-meter-top">
                                    <span>{t("dashboard.profile.complete")}</span>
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
                                <h2>{t("dashboard.steps.title")}</h2>
                                <span className="db-steps-count">{stepsDone}/{steps.length}</span>
                            </header>
                            <div className="cj-progress"><span style={{ width: `${(stepsDone / steps.length) * 100}%` }} /></div>
                            <ul className="db-steps-list">
                                {steps.map((step) => (
                                    <li key={step.key} className={step.done ? "done" : ""}>
                                        <span className="db-step-check" aria-hidden="true">{step.done && <Icon name="check" size={12} strokeWidth={3} />}</span>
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
                            <h2>{t("dashboard.chats.title")}</h2>
                            <Link to="/conversations" className="db-link">{t("dashboard.seeAll")}</Link>
                        </header>
                        {conversations.loading && !conversations.items.length ? (
                            <div className="db-skeleton-list">{[0, 1].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : conversations.items.length ? (
                            <div className="db-convos">
                                {conversations.items.slice(0, 4).map((item) => {
                                    const name = item.other_name || (item.other_username ? `@${item.other_username}` : t("dashboard.someone"))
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
                                <span aria-hidden="true"><Icon name="chat" size={20} /></span>
                                <p>{t("dashboard.chats.empty")}</p>
                            </div>
                        )}
                    </section>

                    <section className="db-card">
                        <header className="db-card-head compact">
                            <h2>{skills.length ? t("dashboard.suggest.titleMatched") : t("dashboard.suggest.titleNew")}</h2>
                            <Link to="/jobs" className="db-link">{t("dashboard.seeAll")}</Link>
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
                                                {score > 0 && <em><Icon name="star" size={11} filled />{t("dashboard.suggest.match")} · </em>}
                                                {formatMoney(job.price, job.currency)}{job.location ? ` · ${job.location}` : ""} · {formatTimeAgo(job.created_at)}
                                            </span>
                                        </button>
                                        <button type="button" className="db-suggest-accept" disabled={acceptingId === job.id} onClick={() => quickAccept(job)} title={t("dashboard.suggest.acceptHint")}>
                                            {acceptingId === job.id ? "..." : t("dashboard.suggest.accept")}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="db-mini-empty">
                                <span aria-hidden="true"><Icon name="search" size={20} /></span>
                                <p>{t("dashboard.suggest.empty")}{skills.length ? "" : ` ${t("dashboard.suggest.addSkills")}`}</p>
                                <Link to="/jobs" className="db-link">{t("dashboard.suggest.allJobs")}<Icon name="arrowRight" size={14} /></Link>
                            </div>
                        )}
                    </section>
                </aside>
            </div>
        </AppLayout>
    )
}
