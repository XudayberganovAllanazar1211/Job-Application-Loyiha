import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import JobCard from "../jobs/JobCard"
import { formatMoney, formatTimeAgo } from "../jobs/jobFormat"
import { useConversations } from "../chat/useConversations"
import { Avatar } from "../chat/ConversationList"
import { formatListTime, messagePreview } from "../chat/chatUtils"
import { buildTodos, greeting, groupMyJobs, profileCompleteness, suggestedJobs, todayLabel } from "../dashboard/dashboardData"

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
    const conversations = useConversations(token)

    const load = useCallback(async () => {
        const [jobResult, profileResult] = await Promise.all([api("/jobs", { token }), api("/profile", { token })])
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
    const unreadTotal = conversations.items.reduce((sum, item) => sum + Number(item.unread || 0), 0)
    const fullName = `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || profile?.username || "Profil"
    const firstName = profile?.first_name || profile?.username || "do‘stim"
    const rating = Number(profile?.avg_rating ?? profile?.average_rating ?? 0)
    const openForOthers = jobs.filter((job) => String(job.status).toLowerCase() === "active" && String(job.user_id) !== userId && job.worker_id == null).length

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

    const summary = loading
        ? "Ma’lumotlar yuklanmoqda..."
        : todos.length
            ? `E’tiboringizni kutayotgan ${todos.length} ta ish bor.`
            : "Hammasi joyida — kutilayotgan vazifa yo‘q."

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
    const showTab = (key) => {
        setTab(key)
        setShowAllJobs(false)
    }

    const stats = [
        { key: "posted", label: "Faol e’lonlarim", value: groups.posted.length, hint: `${groups.posted.reduce((sum, job) => sum + Number(job.proposal_count || 0), 0)} ta taklif` },
        { key: "inProgress", label: "Jarayonda", value: groups.inProgress.length, hint: `${groups.inProgress.filter((job) => String(job.status).toLowerCase() === "payment_pending").length} ta to‘lov kutilmoqda` },
        { key: "finished", label: "Yakunlangan", value: groups.finished.length, hint: `${groups.finished.filter((job) => job.rated_by_me === false).length} ta baho kutilmoqda` },
        { key: "rating", label: "Reytingim", value: rating ? rating.toFixed(1) : "—", hint: rating ? "o‘rtacha baho" : "hali baho yo‘q" }
    ]

    return (
        <AppLayout title={`${greeting(new Date().getHours())}, ${firstName}!`} subtitle={`${todayLabel()} · ${summary}`}>
            {notice && (
                <div className={`notice ${notice.tone} db-notice`} role="status">
                    <span>{notice.text}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Yopish">×</button>
                </div>
            )}

            <nav className="db-quick" aria-label="Tezkor amallar">
                <Link to="/create" className="db-quick-item primary">
                    <span className="db-quick-icon" aria-hidden="true">＋</span>
                    <span className="db-quick-text"><strong>Ish e’lon qilish</strong><small>Mutaxassis toping</small></span>
                </Link>
                <Link to="/jobs" className="db-quick-item">
                    <span className="db-quick-icon" aria-hidden="true">🔎</span>
                    <span className="db-quick-text"><strong>Ish topish</strong><small>{openForOthers} ta ochiq e’lon</small></span>
                </Link>
                <Link to="/conversations" className="db-quick-item">
                    <span className="db-quick-icon" aria-hidden="true">💬</span>
                    <span className="db-quick-text"><strong>Suhbatlar</strong><small>{unreadTotal ? `${unreadTotal} ta o‘qilmagan` : "Yangi xabar yo‘q"}</small></span>
                    {unreadTotal > 0 && <b className="db-dot">{unreadTotal > 99 ? "99+" : unreadTotal}</b>}
                </Link>
                <Link to="/payments" className="db-quick-item">
                    <span className="db-quick-icon" aria-hidden="true">👛</span>
                    <span className="db-quick-text"><strong>Hamyon</strong><small>{formatMoney(profile?.balance ?? 0)}</small></span>
                </Link>
            </nav>

            <div className="db-stats">
                {stats.map((item) => (
                    <button
                        type="button"
                        key={item.key}
                        className={`db-stat ${tab === item.key ? "active" : ""}`}
                        onClick={() => {
                            if (item.key === "rating") {
                                navigate("/profile")
                                return
                            }
                            showTab(item.key)
                            document.getElementById("db-my-jobs")?.scrollIntoView({ behavior: "smooth", block: "start" })
                        }}
                    >
                        <span className="db-stat-label">{item.label}</span>
                        <strong className="db-stat-value">{loading ? "…" : item.value}</strong>
                        <small>{loading ? " " : item.hint}</small>
                    </button>
                ))}
            </div>

            <div className="db-grid">
                <div className="db-main">
                    <section className="db-card">
                        <header className="db-card-head">
                            <div>
                                <h2>Sizdan kutilmoqda</h2>
                                <p>Javob, to‘lov yoki tasdiq kutayotgan ishlar.</p>
                            </div>
                            {todos.length > 0 && <span className="jobs-count-pill">{todos.length}</span>}
                        </header>
                        {loading ? (
                            <div className="db-skeleton-list">{[0, 1, 2].map((index) => <span key={index} className="skeleton" />)}</div>
                        ) : todos.length === 0 ? (
                            <div className="db-allclear">
                                <span aria-hidden="true">✓</span>
                                <div>
                                    <strong>Hammasi joyida</strong>
                                    <p>Hozircha sizning harakatingizni kutayotgan narsa yo‘q.</p>
                                </div>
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
                            <div>
                                <h2>Mening ishlarim</h2>
                                <p>Siz joylagan va bajarayotgan ishlar.</p>
                            </div>
                            <input
                                className="input db-search"
                                type="search"
                                placeholder="Ishlarim ichidan qidirish"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                aria-label="Ishlarim ichidan qidirish"
                            />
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
                                    {visibleJobs.map((job) => (
                                        <JobCard key={job.id} job={job} layout="list" isMine={String(job.user_id) === userId} onSelect={openJob} />
                                    ))}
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
                </div>

                <aside className="db-side">
                    <section className="db-card db-profile">
                        <div className="db-profile-head">
                            <Avatar url={profile?.avatar_url} name={fullName} />
                            <div>
                                <strong>{fullName}</strong>
                                <small>@{profile?.username || "—"}{rating ? ` · ${rating.toFixed(1)} ★` : ""}</small>
                            </div>
                        </div>
                        <div className="db-profile-meter">
                            <div className="db-profile-meter-top">
                                <span>Profil to‘liqligi</span>
                                <strong>{completeness.percent}%</strong>
                            </div>
                            <div className="cj-progress" role="progressbar" aria-valuenow={completeness.percent} aria-valuemin={0} aria-valuemax={100}>
                                <span style={{ width: `${completeness.percent}%` }} />
                            </div>
                        </div>
                        {completeness.missing.length > 0 ? (
                            <>
                                <p className="db-soft">To‘liq profil ko‘proq ishonch va taklif olib keladi. Qo‘shing:</p>
                                <ul className="db-missing">
                                    {completeness.missing.map((item) => <li key={item.key}>{item.label}</li>)}
                                </ul>
                            </>
                        ) : <p className="db-soft">Ajoyib! Profilingiz to‘liq.</p>}
                        <Link className="btn btn-secondary db-block-btn" to="/profile">Profilni tahrirlash</Link>
                    </section>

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
                        ) : <p className="db-soft">Ish qabul qilingach, bu yerda suhbatlar paydo bo‘ladi.</p>}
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
                            <p className="db-soft">Hozircha boshqalardan ochiq e’lon yo‘q.{skills.length ? "" : " Profilingizga ko‘nikmalar qo‘shsangiz, mos ishlar shu yerda chiqadi."}</p>
                        )}
                    </section>
                </aside>
            </div>
        </AppLayout>
    )
}
