import { useCallback, useEffect, useMemo, useState } from "react"
import { Navigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import AdminWithdrawals from "../admin/AdminWithdrawals"
import Icon from "../components/Icon"
import { api } from "../api"
import { getLocale, hasTranslation, t } from "../i18n/index.js"
import { formatMoney } from "../jobs/jobFormat.js"

const PAGE_SIZE = 10

const money = (value, currency) => formatMoney(Number(value || 0), currency)
const shortName = (item) => (item.first_name || item.last_name ? ((item.first_name || "") + " " + (item.last_name || "")).trim() : "—")

const JOB_STATUSES = ["active", "payment_pending", "accepted", "pending_finish", "finished", "blocked"]
const REPORT_STATUSES = ["open", "reviewing", "resolved", "rejected"]
const BLOCK_TYPES = ["full", "chat", "job_creation", "job_accept", "proposal", "rating", "withdrawal"]

// Text for a machine value (status, block type, audit action...): the translation when
// one exists, otherwise the given fallback or the raw value.
function labelFor(prefix, value, fallback) {
    const key = prefix + value
    return hasTranslation(key) ? t(key) : (fallback || value)
}
const blockLabel = (type, serverLabel) => labelFor("admin.blockType.", type, serverLabel)

// Slices one page out of a filtered list. The requested page is clamped to the last
// page, so a page number that no longer exists (after filtering) shows the last page.
function paginate(items, requestedPage) {
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
    const current = Math.min(Math.max(1, requestedPage), pages)
    return { all: items, page: items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), pages, current }
}

function Pager({ page, pages, total, onChange }) {
    if (pages <= 1) return null
    return (
        <div className="admin-pager">
            <span>{t("admin.pager.results", { count: total })}</span>
            <div className="admin-pager-controls">
                <button className="btn btn-secondary admin-small-btn" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={t("jobs.pagination.prev")}><Icon name="chevronLeft" size={16} /></button>
                <strong>{page} / {pages}</strong>
                <button className="btn btn-secondary admin-small-btn" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label={t("jobs.pagination.next")}><Icon name="chevronRight" size={16} /></button>
            </div>
        </div>
    )
}

export default function Admin() {
    const token = localStorage.getItem("token")
    const user = JSON.parse(localStorage.getItem("user") || "null")

    const [data, setData] = useState(null)
    const [walletSummary, setWalletSummary] = useState(null)
    const [analytics, setAnalytics] = useState(null)
    const [finance, setFinance] = useState(null)
    const [adminBlocks, setAdminBlocks] = useState([])
    const [adminAppeals, setAdminAppeals] = useState([])
    const [audit, setAudit] = useState(null)
    const [moderatingUser, setModeratingUser] = useState(null)
    const [userBlocks, setUserBlocks] = useState([])
    const [blockForm, setBlockForm] = useState({ block_type: "chat", duration_minutes: "1440", reason: "" })
    const [reviewingAppeal, setReviewingAppeal] = useState(null)
    const [appealReviewForm, setAppealReviewForm] = useState({ status: "reviewing", admin_response: "" })
    const [auditPage, setAuditPage] = useState(1)
    const [pendingWithdrawals, setPendingWithdrawals] = useState(0)

    const [notice, setNotice] = useState("")
    const [noticeType, setNoticeType] = useState("ok")
    const [tab, setTab] = useState("dashboard")
    const [globalSearch, setGlobalSearch] = useState("")
    const [searchResults, setSearchResults] = useState(null)
    const [appealQuery, setAppealQuery] = useState("")
    const [appealStatus, setAppealStatus] = useState("all")
    const [appealPage, setAppealPage] = useState(1)
    const [blockQuery, setBlockQuery] = useState("")
    const [blockStatus, setBlockStatus] = useState("active")
    const [blockPage, setBlockPage] = useState(1)

    const [userQuery, setUserQuery] = useState("")
    const [userRole, setUserRole] = useState("all")
    const [userBlocked, setUserBlocked] = useState("all")
    const [userPage, setUserPage] = useState(1)

    const [jobQuery, setJobQuery] = useState("")
    const [jobStatus, setJobStatus] = useState("all")
    const [jobPage, setJobPage] = useState(1)

    const [reportQuery, setReportQuery] = useState("")
    const [reportStatus, setReportStatus] = useState("all")
    const [reportPage, setReportPage] = useState(1)

    const [serviceQuery, setServiceQuery] = useState("")
    const [servicePage, setServicePage] = useState(1)

    const [ratingQuery, setRatingQuery] = useState("")
    const [ratingPage, setRatingPage] = useState(1)

    const [serviceName, setServiceName] = useState("")
    const [serviceParent, setServiceParent] = useState("")

    const [editingUser, setEditingUser] = useState(null)
    const [userForm, setUserForm] = useState({
        username: "", email: "", first_name: "", last_name: "", birthday: "", bio: "", skills: "", password: ""
    })
    const [commissionPercent, setCommissionPercent] = useState("10")

    const fetchAdminData = useCallback(async () => {
        const [result, wallet, stats, financeData, blocks, appeals, withdrawals] = await Promise.all([
            api("/admin/overview", { token }),
            api("/admin/wallet/summary", { token }),
            api("/admin/analytics", { token }),
            api("/admin/finance", { token }),
            api("/admin/blocks?status=active", { token }),
            api("/admin/appeals", { token }),
            api("/admin/withdrawals?status=pending", { token })
        ])
        if (withdrawals?.ok) setPendingWithdrawals(Number(withdrawals.pending_count || 0))
        if (result?.ok) {
            setData(result)
            setCommissionPercent(String(result.settings?.commission_percent ?? 10))
            if (wallet?.ok) setWalletSummary(wallet)
            if (stats?.ok) setAnalytics(stats)
            if (financeData?.ok) setFinance(financeData)
            if (blocks?.ok) setAdminBlocks(blocks.items || [])
            if (appeals?.ok) setAdminAppeals(appeals.items || [])
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || t("admin.notice.loadFailed"))
        }
    }, [token])

    // Reload after an action: clear the old notice first.
    const load = async () => {
        setNotice("")
        await fetchAdminData()
    }

    const loadAudit = useCallback(async (page = 1, q = "") => {
        const result = await api("/admin/audit-log?page=" + page + "&limit=10&q=" + encodeURIComponent(q), { token })
        if (result?.ok) setAudit(result)
    }, [token])

    useEffect(() => {
        if (!token || user?.role !== "admin") return
        const loadOnMount = async () => {
            await Promise.all([fetchAdminData(), loadAudit(1)])
        }
        loadOnMount()
    }, [token, user?.role, fetchAdminData, loadAudit])

    useEffect(() => {
        if (!token || user?.role !== "admin" || !globalSearch.trim()) return
        const timer = setTimeout(async () => {
            const result = await api("/admin/search?q=" + encodeURIComponent(globalSearch.trim()), { token })
            if (result?.ok) setSearchResults(result)
        }, 260)
        return () => clearTimeout(timer)
    }, [globalSearch, token, user?.role])

    const showWithdrawalNotice = useCallback((type, text) => {
        setNoticeType(type)
        setNotice(text)
    }, [])

    const action = async (path, options = {}, successMessage = t("admin.notice.saved")) => {
        setNotice("")
        setNoticeType("ok")
        const result = await api(path, { token, ...options })
        if (!result?.ok) {
            setNoticeType("warn")
            setNotice(result?.msg || t("admin.notice.failed"))
            return false
        }
        setNotice(result?.msg || successMessage)
        await load()
        await loadAudit(1)
        return true
    }

    const saveCommission = async (event) => {
        event.preventDefault()
        const value = Number(commissionPercent)
        if (!Number.isFinite(value) || value < 0 || value > 100) {
            setNoticeType("warn")
            setNotice(t("admin.notice.commissionRange"))
            return
        }
        await action("/admin/settings/commission", {
            method: "PATCH",
            body: { commission_percent: value }
        }, t("admin.notice.commissionSaved"))
    }

    const changeRole = async (item, role) => {
        if (role === item.role) return
        await action("/admin/user-role", {
            method: "PATCH",
            body: { user_id: item.id, role }
        }, t("admin.notice.roleChanged"))
    }

    const openModeration = async (item) => {
        setModeratingUser(item)
        setBlockForm({ block_type: "chat", duration_minutes: "1440", reason: "" })
        const result = await api("/admin/user/" + item.id + "/blocks", { token })
        if (result?.ok) setUserBlocks(result.blocks || [])
        else setUserBlocks([])
    }

    const createUserBlock = async (event) => {
        event.preventDefault()
        if (!moderatingUser) return
        const result = await action("/admin/user/" + moderatingUser.id + "/block", {
            method: "POST",
            body: {
                block_type: blockForm.block_type,
                duration_minutes: blockForm.duration_minutes || null,
                reason: blockForm.reason.trim()
            }
        }, t("admin.notice.blockAdded"))
        if (result) {
            setBlockForm({ block_type: "chat", duration_minutes: "1440", reason: "" })
            const refreshed = await api("/admin/user/" + moderatingUser.id + "/blocks", { token })
            if (refreshed?.ok) setUserBlocks(refreshed.blocks || [])
        }
    }

    const liftBlock = async (block) => {
        if (!window.confirm(t("admin.confirm.liftBlock", { id: block.id }))) return
        const ok = await action("/admin/block/" + block.id, { method: "PATCH", body: { action: "lift" } }, t("admin.notice.blockLifted"))
        if (ok && moderatingUser) {
            const refreshed = await api("/admin/user/" + moderatingUser.id + "/blocks", { token })
            if (refreshed?.ok) setUserBlocks(refreshed.blocks || [])
        }
    }

    const openAppealReview = (item) => {
        setReviewingAppeal(item)
        setAppealReviewForm({ status: item.status === "open" ? "reviewing" : item.status, admin_response: item.admin_response || "" })
    }

    const submitAppealReview = async (event) => {
        event.preventDefault()
        if (!reviewingAppeal) return
        const ok = await action("/admin/appeal/" + reviewingAppeal.id, {
            method: "PATCH",
            body: appealReviewForm
        }, t("admin.notice.appealSaved"))
        if (ok) setReviewingAppeal(null)
    }

    const editUser = (item) => {
        setEditingUser(item)
        setUserForm({
            username: item.username || "",
            email: item.email || "",
            first_name: item.first_name || "",
            last_name: item.last_name || "",
            birthday: item.birthday || "",
            bio: item.bio || "",
            skills: item.skills || "",
            password: ""
        })
    }

    const saveUser = async (event) => {
        event.preventDefault()
        if (!editingUser) return
        const ok = await action("/admin/user/" + editingUser.id, { method: "PATCH", body: userForm }, t("admin.notice.userSaved"))
        if (ok) {
            if (editingUser.id === user.id) {
                const safe = { ...userForm }
                delete safe.password
                localStorage.setItem("user", JSON.stringify({ ...user, ...safe }))
            }
            setEditingUser(null)
        }
    }

    const addTestBalance = async (item) => {
        const value = window.prompt(t("admin.prompt.testBalance", { username: item.username }))
        if (value === null) return
        const amount = Number(value)
        if (!Number.isFinite(amount) || amount <= 0) {
            setNoticeType("warn")
            setNotice(t("admin.notice.amountInvalid"))
            return
        }
        await action("/admin/wallet/" + item.id, { method: "POST", body: { amount } }, t("admin.notice.balanceAdded"))
    }

    const deleteUser = async (item) => {
        if (!window.confirm(t("admin.confirm.deleteUser", { username: item.username }))) return
        await action("/admin/user/" + item.id, { method: "DELETE" }, t("admin.notice.userDeleted"))
    }

    const updateJobStatus = async (item, status) => {
        if (status === item.status) return
        await action("/admin/job/" + item.id, { method: "PATCH", body: { status } }, t("admin.notice.jobStatusChanged"))
    }

    const deleteJob = async (item) => {
        if (!window.confirm(t("admin.confirm.deleteJob", { id: item.id, title: item.title }))) return
        await action("/admin/job/" + item.id, { method: "DELETE" }, t("admin.notice.jobDeleted"))
    }

    const createService = async (event) => {
        event.preventDefault()
        if (!serviceName.trim()) {
            setNoticeType("warn")
            setNotice(t("admin.notice.serviceNameRequired"))
            return
        }
        const ok = await action("/admin/service", {
            method: "POST",
            body: { name: serviceName.trim(), parent_id: serviceParent || null }
        }, t("admin.notice.serviceAdded"))
        if (ok) {
            setServiceName("")
            setServiceParent("")
        }
    }

    const deleteService = async (item) => {
        if (!window.confirm(t("admin.confirm.deleteService", { name: item.name }))) return
        await action("/admin/service/" + item.id, { method: "DELETE" }, t("admin.notice.serviceDeleted"))
    }

    const deleteRating = async (item) => {
        if (!window.confirm(t("admin.confirm.deleteRating", { id: item.id }))) return
        await action("/admin/rating/" + item.id, { method: "DELETE" }, t("admin.notice.ratingDeleted"))
    }

    const updateReport = async (item, status) => {
        if (status === item.status) return
        await action("/admin/report/" + item.id, { method: "PATCH", body: { status } }, t("admin.notice.reportStatusChanged"))
    }

    const openReportAttachment = async (report) => {
        if (!report?.id || !report.attachment_url) return
        try {
            const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")
            const response = await fetch(apiBase + "/admin/report/" + report.id + "/attachment", {
                headers: { Authorization: "Bearer " + token }
            })
            if (!response.ok) throw new Error("attachment " + response.status)
            const blob = await response.blob()
            const objectUrl = URL.createObjectURL(blob)
            window.open(objectUrl, "_blank", "noopener,noreferrer")
            setTimeout(() => URL.revokeObjectURL(objectUrl), 60000)
        } catch {
            setNoticeType("warn")
            setNotice(t("admin.notice.fileFailed"))
        }
    }

    const users = useMemo(() => {
        const q = userQuery.trim().toLowerCase()
        const items = (data?.users || []).filter((item) => {
            const text = [item.username, item.email, item.first_name, item.last_name].join(" ").toLowerCase()
            return (!q || text.includes(q)) &&
                (userRole === "all" || item.role === userRole) &&
                (userBlocked === "all" || (userBlocked === "blocked" ? Number(item.is_blocked || 0) === 1 : Number(item.is_blocked || 0) === 0))
        })
        return paginate(items, userPage)
    }, [data, userQuery, userRole, userBlocked, userPage])

    const jobs = useMemo(() => {
        const q = jobQuery.trim().toLowerCase()
        const items = (data?.jobs || []).filter((item) => {
            const text = [item.title, item.creator_username, item.worker_username, item.location].join(" ").toLowerCase()
            return (!q || text.includes(q) || String(item.id).includes(q)) && (jobStatus === "all" || item.status === jobStatus)
        })
        return paginate(items, jobPage)
    }, [data, jobQuery, jobStatus, jobPage])

    const reports = useMemo(() => {
        const q = reportQuery.trim().toLowerCase()
        const items = (data?.reports || []).filter((item) => {
            const text = [item.reason, item.details, item.reporter_username, item.reported_username].join(" ").toLowerCase()
            return (!q || text.includes(q) || String(item.id).includes(q)) && (reportStatus === "all" || item.status === reportStatus)
        })
        return paginate(items, reportPage)
    }, [data, reportQuery, reportStatus, reportPage])

    const services = useMemo(() => {
        const q = serviceQuery.trim().toLowerCase()
        const items = (data?.services || []).filter((item) => !q || [item.name, item.parent_name].join(" ").toLowerCase().includes(q) || String(item.id).includes(q))
        return paginate(items, servicePage)
    }, [data, serviceQuery, servicePage])

    const filteredAppeals = useMemo(() => {
        const q = appealQuery.trim().toLowerCase()
        const items = adminAppeals.filter((item) => {
            const text = [item.username, item.appeal_text, item.block_reason, item.block_type].join(" ").toLowerCase()
            return (!q || text.includes(q) || String(item.id).includes(q) || String(item.block_id).includes(q)) &&
                (appealStatus === "all" || item.status === appealStatus)
        })
        return paginate(items, appealPage)
    }, [adminAppeals, appealQuery, appealStatus, appealPage])

    const filteredBlocks = useMemo(() => {
        const q = blockQuery.trim().toLowerCase()
        const items = adminBlocks.filter((item) => {
            const text = [item.username, item.reason, item.block_type, item.block_label].join(" ").toLowerCase()
            return (!q || text.includes(q) || String(item.id).includes(q) || String(item.user_id).includes(q)) &&
                (blockStatus === "all" || (blockStatus === "active" ? item.active : !item.active))
        })
        return paginate(items, blockPage)
    }, [adminBlocks, blockQuery, blockStatus, blockPage])

    const ratings = useMemo(() => {
        const q = ratingQuery.trim().toLowerCase()
        const items = (data?.ratings || []).filter((item) => !q || [item.from_username, item.to_username, item.comment].join(" ").toLowerCase().includes(q) || String(item.job_id).includes(q))
        return paginate(items, ratingPage)
    }, [data, ratingQuery, ratingPage])


    const serviceTree = useMemo(() => {
        const map = {}
        for (const item of (data?.services || [])) {
            map[item.id] = { ...item, children: [] }
        }
        const roots = []
        Object.values(map).forEach((item) => {
            if (item.parent_id && map[item.parent_id]) map[item.parent_id].children.push(item)
            else roots.push(item)
        })
        const flatten = (items, depth = 0, out = []) => {
            items.sort((a, b) => a.name.localeCompare(b.name))
            items.forEach((item) => {
                out.push({ ...item, depth })
                flatten(item.children, depth + 1, out)
            })
            return out
        }
        return flatten(roots)
    }, [data])

    const navTabs = [
        ["dashboard", t("admin.tabs.dashboard")],
        ["users", t("admin.tabs.users")],
        ["jobs", t("admin.tabs.jobs")],
        ["services", t("admin.tabs.services")],
        ["reports", t("admin.tabs.reports")],
        ["blocks", t("admin.tabs.blocks")],
        ["appeals", t("admin.tabs.appeals")],
        ["finance", t("admin.tabs.finance")],
        ["withdrawals", t("admin.tabs.withdrawals")],
        ["ratings", t("admin.tabs.ratings")],
        ["audit", t("admin.tabs.audit")],
        ["settings", t("admin.tabs.settings")]
    ]

    const stats = data?.stats || {}
    const paymentTotal = (analytics?.payments || []).reduce((sum, item) => sum + Number(item.amount || 0), 0)
    const completedPayments = (analytics?.payments || []).find((item) => item.status === "released")
    const appealClosed = reviewingAppeal?.status === "approved" || reviewingAppeal?.status === "rejected"

    if (!token) return <Navigate to="/login" replace />
    if (user?.role !== "admin") return <Navigate to="/" replace />

    return (
        <AppLayout title={t("admin.title")} subtitle={t("admin.subtitle")}>
            {notice && <div className={"notice " + (noticeType === "ok" ? "ok" : "warn")} style={{ marginBottom: 16 }}>{notice}</div>}

            <div className="admin-search-panel card">
                <div>
                    <strong>{t("admin.search.title")}</strong>
                </div>
                <input className="input" value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)} placeholder={t("admin.search.placeholder")} />
                {searchResults && globalSearch.trim() && (
                    <div className="admin-search-results">
                        {searchResults.users?.length > 0 && <div><span>{t("admin.tabs.users")}</span>{searchResults.users.map((item) => <button key={item.id} onClick={() => { setTab("users"); setUserQuery(item.username); setSearchResults(null) }}>@{item.username} · {item.email}</button>)}</div>}
                        {searchResults.jobs?.length > 0 && <div><span>{t("admin.tabs.jobs")}</span>{searchResults.jobs.map((item) => <button key={item.id} onClick={() => { setTab("jobs"); setJobQuery(String(item.id)); setSearchResults(null) }}>#{item.id} · {item.title}</button>)}</div>}
                        {searchResults.services?.length > 0 && <div><span>{t("admin.tabs.services")}</span>{searchResults.services.map((item) => <button key={item.id} onClick={() => { setTab("services"); setServiceQuery(item.name); setSearchResults(null) }}>#{item.id} · {item.name}</button>)}</div>}
                        {searchResults.reports?.length > 0 && <div><span>{t("admin.tabs.reports")}</span>{searchResults.reports.map((item) => <button key={item.id} onClick={() => { setTab("reports"); setReportQuery(String(item.id)); setSearchResults(null) }}>#{item.id} · {item.reason}</button>)}</div>}
                        {!searchResults.users?.length && !searchResults.jobs?.length && !searchResults.services?.length && !searchResults.reports?.length && <div className="admin-search-empty">{t("admin.search.empty")}</div>}
                    </div>
                )}
            </div>

            <div className="admin-stat-grid">
                <div className="card admin-stat"><span>{t("admin.tabs.users")}</span><strong>{stats.users ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.activeJobs")}</span><strong>{stats.active_jobs ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.finishedJobs")}</span><strong>{stats.finished_jobs ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.openReports")}</span><strong>{stats.pending_reports ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.blockedJobs")}</span><strong>{stats.blocked_jobs ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.tabs.services")}</span><strong>{stats.services ?? 0}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.escrow")}</span><strong>{money(walletSummary?.escrow_balance)}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.revenue")}</span><strong>{money(walletSummary?.platform_balance)}</strong></div>
                <div className="card admin-stat"><span>{t("admin.stats.admins")}</span><strong>{stats.admins ?? 0}</strong></div>
            </div>

            <div className="card admin-panel">
                <div className="admin-toolbar">
                    <div>
                        <strong>{t("admin.toolbar.title")}</strong>
                    </div>
                    <button className="btn btn-secondary" onClick={load}>{t("admin.refresh")}</button>
                </div>

                <div className="admin-tabs">
                    {navTabs.map(([key, label]) => (
                        <button key={key} className={"admin-tab " + (tab === key ? "active" : "")} onClick={() => setTab(key)}>
                            {label}
                            {key === "reports" && stats.pending_reports > 0 && <b className="admin-tab-count">{stats.pending_reports}</b>}
                            {key === "withdrawals" && pendingWithdrawals > 0 && <b className="admin-tab-count">{pendingWithdrawals}</b>}
                        </button>
                    ))}
                </div>

                {!data && <div className="muted" style={{ padding: 24 }}>{t("admin.loading")}</div>}

                {data && tab === "dashboard" && (
                    <div className="admin-dashboard">
                        <div className="admin-dashboard-grid">
                            <div className="card admin-overview-card">
                                <div className="admin-section-head"><div><h2>{t("admin.dashboard.health.title")}</h2></div></div>
                                <div className="admin-health-grid">
                                    <div><small>{t("admin.dashboard.totalPayments")}</small><strong>{money(paymentTotal)}</strong><span>{t("admin.dashboard.totalPaymentsHint")}</span></div>
                                    <div><small>{t("admin.dashboard.released")}</small><strong>{money(completedPayments?.amount)}</strong><span>{t("admin.dashboard.releasedHint")}</span></div>
                                    <div><small>{t("admin.stats.escrow")}</small><strong>{money(walletSummary?.escrow_balance)}</strong><span>{t("admin.dashboard.escrowHint")}</span></div>
                                    <div><small>{t("admin.dashboard.commission")}</small><strong>{Number(data.settings?.commission_percent || 0).toLocaleString(getLocale())}%</strong><span>{t("admin.dashboard.commissionHint")}</span></div>
                                </div>
                            </div>

                            <div className="card admin-overview-card">
                                <div className="admin-section-head"><div><h2>{t("admin.dashboard.topServices.title")}</h2></div><button className="link" onClick={() => setTab("services")}>{t("admin.dashboard.seeAll")}</button></div>
                                <div className="admin-mini-list">
                                    {(analytics?.top_services || []).slice(0, 8).map((item, index) => <div key={item.name + index}><strong>{item.name}</strong><b>{item.total}</b></div>)}
                                    {!analytics?.top_services?.length && <span className="muted">{t("admin.dashboard.noStats")}</span>}
                                </div>
                            </div>
                        </div>

                        <div className="card admin-overview-card">
                            <div className="admin-section-head"><div><h2>{t("admin.dashboard.recent.title")}</h2></div><button className="link" onClick={() => setTab("audit")}>{t("admin.tabs.audit")}</button></div>
                            <div className="admin-audit-feed">
                                {(audit?.items || []).slice(0, 8).map((item) => <div key={item.id}><span className="admin-audit-dot"></span><div><strong>{labelFor("admin.auditAction.", item.action)}</strong><p>{item.details || "—"} · {item.admin_username || "admin"}</p></div><time>{item.created_at || "—"}</time></div>)}
                                {!audit?.items?.length && <span className="muted">{t("admin.dashboard.recent.empty")}</span>}
                            </div>
                        </div>
                    </div>
                )}

                {data && tab === "users" && (
                    <div className="admin-section">
                        <div className="admin-filters">
                            <input className="input" placeholder={t("admin.users.searchPlaceholder")} value={userQuery} onChange={(e) => { setUserPage(1); setUserQuery(e.target.value) }} />
                            <select className="select" value={userRole} onChange={(e) => { setUserPage(1); setUserRole(e.target.value) }}>
                                <option value="all">{t("admin.filter.allRoles")}</option>
                                <option value="user">{t("admin.role.user")}</option>
                                <option value="admin">{t("admin.role.admin")}</option>
                            </select>
                            <select className="select" value={userBlocked} onChange={(e) => { setUserPage(1); setUserBlocked(e.target.value) }}>
                                <option value="all">{t("admin.filter.allStatuses")}</option>
                                <option value="blocked">{t("admin.userState.blocked")}</option>
                                <option value="active">{t("admin.userState.active")}</option>
                            </select>
                        </div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.user")}</th><th>{t("admin.col.email")}</th><th>{t("admin.col.role")}</th><th>{t("admin.col.status")}</th><th>{t("admin.col.rating")}</th><th>{t("admin.col.balance")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>
                                    {users.page.map((item) => (
                                        <tr key={item.id}>
                                            <td>#{item.id}</td>
                                            <td><strong>@{item.username}</strong><small>{shortName(item)}</small></td>
                                            <td>{item.email}</td>
                                            <td><select className="admin-action-select" value={item.role} disabled={item.id === user.id} onChange={(e) => changeRole(item, e.target.value)}><option value="user">{t("admin.role.user")}</option><option value="admin">{t("admin.role.admin")}</option></select></td>
                                            <td><span className={"admin-badge " + (Number(item.is_blocked) ? "danger" : "success")}>{Number(item.is_blocked) ? t("admin.userState.blocked") : t("admin.userState.active")}</span></td>
                                            <td>{Number(item.average_rating || 0).toFixed(1)}</td>
                                            <td><strong>{money(item.balance)}</strong></td>
                                            <td><div className="admin-row-actions">
                                                <button className="btn btn-secondary admin-small-btn" onClick={() => editUser(item)}>{t("admin.users.edit")}</button>
                                                <button className="btn btn-secondary admin-small-btn" onClick={() => openModeration(item)}>{t("admin.users.moderate")}</button>
                                                <button className="btn btn-secondary admin-small-btn" onClick={() => addTestBalance(item)}>{t("admin.users.addMoney")}</button>
                                                <button className="btn btn-danger admin-small-btn" disabled={item.id === user.id || item.role === "admin"} onClick={() => deleteUser(item)}>{t("admin.delete")}</button>
                                            </div></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!users.page.length && <div className="empty-state">{t("admin.users.empty")}</div>}
                        <Pager page={users.current} pages={users.pages} total={users.all.length} onChange={setUserPage} />
                    </div>
                )}

                {data && tab === "jobs" && (
                    <div className="admin-section">
                        <div className="admin-filters">
                            <input className="input" placeholder={t("admin.jobs.searchPlaceholder")} value={jobQuery} onChange={(e) => { setJobPage(1); setJobQuery(e.target.value) }} />
                            <select className="select" value={jobStatus} onChange={(e) => { setJobPage(1); setJobStatus(e.target.value) }}>
                                <option value="all">{t("admin.filter.allStatuses")}</option>
                                {JOB_STATUSES.map((key) => <option key={key} value={key}>{t("admin.jobStatus." + key)}</option>)}
                            </select>
                        </div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.job")}</th><th>{t("admin.col.client")}</th><th>{t("admin.col.worker")}</th><th>{t("admin.col.price")}</th><th>{t("admin.col.status")}</th><th>{t("admin.col.location")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>
                                    {jobs.page.map((item) => (
                                        <tr key={item.id}>
                                            <td>#{item.id}</td><td><strong>{item.title}</strong><small>{item.created_at || "—"}</small></td>
                                            <td>@{item.creator_username || "—"}</td><td>@{item.worker_username || "—"}</td>
                                            <td><strong>{money(item.price, item.currency || "UZS")}</strong></td>
                                            <td><select className="admin-action-select" value={item.status || "active"} onChange={(e) => updateJobStatus(item, e.target.value)}>{JOB_STATUSES.map((key) => <option key={key} value={key}>{t("admin.jobStatus." + key)}</option>)}</select></td>
                                            <td>{item.location || "—"}</td>
                                            <td><button className="btn btn-danger admin-small-btn" onClick={() => deleteJob(item)}>{t("admin.delete")}</button></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!jobs.page.length && <div className="empty-state">{t("admin.jobs.empty")}</div>}
                        <Pager page={jobs.current} pages={jobs.pages} total={jobs.all.length} onChange={setJobPage} />
                    </div>
                )}

                {data && tab === "services" && (
                    <div className="admin-section">
                        <form className="admin-create-service" onSubmit={createService}>
                            <input className="input" placeholder={t("admin.services.namePlaceholder")} value={serviceName} onChange={(e) => setServiceName(e.target.value)} />
                            <select className="select admin-parent-select" value={serviceParent} onChange={(e) => setServiceParent(e.target.value)}>
                                <option value="">{t("admin.services.topLevel")}</option>
                                {serviceTree.map((item) => <option key={item.id} value={item.id}>{"— ".repeat(item.depth)}{item.name}</option>)}
                            </select>
                            <button className="btn btn-primary" type="submit">{t("admin.services.add")}</button>
                        </form>
                        <div className="admin-filters"><input className="input" placeholder={t("admin.services.searchPlaceholder")} value={serviceQuery} onChange={(e) => { setServicePage(1); setServiceQuery(e.target.value) }} /></div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.service")}</th><th>{t("admin.col.parent")}</th><th>{t("admin.col.createdBy")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>
                                    {services.page.map((item) => (
                                        <tr key={item.id}><td>#{item.id}</td><td><strong>{item.name}</strong></td><td>{item.parent_name || t("admin.services.topLevel")}</td><td>{item.created_by || t("admin.services.system")}</td><td><button className="btn btn-danger admin-small-btn" onClick={() => deleteService(item)}>{t("admin.delete")}</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!services.page.length && <div className="empty-state">{t("admin.services.empty")}</div>}
                        <Pager page={services.current} pages={services.pages} total={services.all.length} onChange={setServicePage} />
                    </div>
                )}

                {data && tab === "reports" && (
                    <div className="admin-section">
                        <div className="admin-filters">
                            <input className="input" placeholder={t("admin.reports.searchPlaceholder")} value={reportQuery} onChange={(e) => { setReportPage(1); setReportQuery(e.target.value) }} />
                            <select className="select" value={reportStatus} onChange={(e) => { setReportPage(1); setReportStatus(e.target.value) }}>
                                <option value="all">{t("admin.filter.allStatuses")}</option>{REPORT_STATUSES.map((key) => <option key={key} value={key}>{t("admin.reportStatus." + key)}</option>)}
                            </select>
                        </div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.reporter")}</th><th>{t("admin.col.reported")}</th><th>{t("admin.col.source")}</th><th>{t("admin.col.reason")}</th><th>{t("admin.col.details")}</th><th>{t("admin.col.file")}</th><th>{t("admin.col.date")}</th><th>{t("admin.col.status")}</th></tr></thead>
                                <tbody>
                                    {reports.page.map((item) => (
                                        <tr key={item.id}>
                                            <td>#{item.id}</td><td>@{item.reporter_username || "—"}</td><td>@{item.reported_username || "—"}</td>
                                            <td>{item.message_id ? t("admin.reports.sourceMessage", { id: item.message_id }) : t("admin.reports.sourceJob", { id: item.job_id || "—" })}</td>
                                            <td><strong>{item.reason}</strong></td><td>{item.details || "—"}</td>
                                            <td>{item.attachment_url ? <button className="btn btn-secondary admin-small-btn" onClick={() => openReportAttachment(item)}>{t("admin.reports.openFile")}</button> : "—"}</td>
                                            <td>{item.created_at || "—"}</td>
                                            <td><select className="admin-action-select" value={item.status} onChange={(e) => updateReport(item, e.target.value)}>{REPORT_STATUSES.map((key) => <option key={key} value={key}>{t("admin.reportStatus." + key)}</option>)}</select></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!reports.page.length && <div className="empty-state">{t("admin.reports.empty")}</div>}
                        <Pager page={reports.current} pages={reports.pages} total={reports.all.length} onChange={setReportPage} />
                    </div>
                )}

                {data && tab === "blocks" && (
                    <div className="admin-section">
                        <div className="admin-filters">
                            <input className="input" placeholder={t("admin.blocks.searchPlaceholder")} value={blockQuery} onChange={(e) => { setBlockPage(1); setBlockQuery(e.target.value) }} />
                            <select className="select" value={blockStatus} onChange={(e) => { setBlockPage(1); setBlockStatus(e.target.value) }}><option value="active">{t("admin.blocks.filterActive")}</option><option value="all">{t("admin.blocks.filterAll")}</option><option value="lifted">{t("admin.blocks.filterLifted")}</option></select>
                        </div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.user")}</th><th>{t("admin.col.blockType")}</th><th>{t("admin.col.reason")}</th><th>{t("admin.col.started")}</th><th>{t("admin.col.ends")}</th><th>{t("admin.col.admin")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>{filteredBlocks.page.map((item) => <tr key={item.id}>
                                    <td>#{item.id}</td><td><strong>@{item.username}</strong><small>{t("admin.userId", { id: item.user_id })}</small></td>
                                    <td><span className={"admin-badge " + (item.active ? "danger" : "neutral")}>{blockLabel(item.block_type, item.block_label)}</span></td>
                                    <td>{item.reason}</td><td>{item.created_at || "—"}</td><td>{item.expires_at || t("admin.noEndDate")}</td><td>@{item.admin_username || "—"}</td>
                                    <td>{item.active ? <button className="btn btn-secondary admin-small-btn" onClick={() => liftBlock(item)}>{t("admin.blocks.lift")}</button> : "—"}</td>
                                </tr>)}</tbody>
                            </table>
                        </div>
                        {!filteredBlocks.page.length && <div className="empty-state">{t("admin.blocks.empty")}</div>}
                        <Pager page={filteredBlocks.current} pages={filteredBlocks.pages} total={filteredBlocks.all.length} onChange={setBlockPage} />
                    </div>
                )}

                {data && tab === "appeals" && (
                    <div className="admin-section">
                        <div className="admin-filters">
                            <input className="input" placeholder={t("admin.appeals.searchPlaceholder")} value={appealQuery} onChange={(e) => { setAppealPage(1); setAppealQuery(e.target.value) }} />
                            <select className="select" value={appealStatus} onChange={(e) => { setAppealPage(1); setAppealStatus(e.target.value) }}><option value="all">{t("admin.filter.allStatuses")}</option><option value="open">{t("admin.appealStatus.open")}</option><option value="reviewing">{t("admin.appealStatus.reviewing")}</option><option value="approved">{t("admin.appealStatus.approved")}</option><option value="rejected">{t("admin.appealStatus.rejected")}</option></select>
                        </div>
                        <div className="admin-table-wrap">
                            <table className="admin-table admin-appeal-table">
                                <thead><tr><th>{t("admin.col.appeal")}</th><th>{t("admin.col.user")}</th><th>{t("admin.col.block")}</th><th>{t("admin.col.blockReason")}</th><th>{t("admin.col.appealText")}</th><th>{t("admin.col.date")}</th><th>{t("admin.col.status")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>{filteredAppeals.page.map((item) => <tr key={item.id}>
                                    <td><strong>#{item.id}</strong><small>{t("admin.appeals.blockRef", { id: item.block_id })}</small></td>
                                    <td><strong>@{item.username}</strong><small>{t("admin.userId", { id: item.user_id })}</small></td>
                                    <td><span className="admin-badge danger">{blockLabel(item.block_type, item.block_label)}</span><small>{item.expires_at ? t("admin.endsAt", { date: item.expires_at }) : t("admin.noEndDate")}</small></td>
                                    <td>{item.block_reason}</td>
                                    <td className="admin-long-cell">{item.appeal_text}</td>
                                    <td>{item.created_at || "—"}</td>
                                    <td><span className={"admin-badge " + (item.status === "approved" ? "success" : item.status === "rejected" ? "danger" : "neutral")}>{labelFor("admin.appealStatus.", item.status)}</span></td>
                                    <td><button className="btn btn-primary admin-small-btn" onClick={() => openAppealReview(item)}>{t("admin.appeals.review")}</button></td>
                                </tr>)}</tbody>
                            </table>
                        </div>
                        {!filteredAppeals.page.length && <div className="empty-state">{t("admin.appeals.empty")}</div>}
                        <Pager page={filteredAppeals.current} pages={filteredAppeals.pages} total={filteredAppeals.all.length} onChange={setAppealPage} />
                    </div>
                )}

                {data && tab === "finance" && (
                    <div className="admin-section">
                        <div className="admin-finance-grid">
                            <div className="card admin-finance-main"><span>{t("admin.finance.platform.eyebrow")}</span><strong>{money(finance?.wallet?.balance)}</strong><small>{t("admin.finance.platform.hint")}</small></div>
                            <div className="card admin-finance-main"><span>{t("admin.finance.escrow.eyebrow")}</span><strong>{money(finance?.wallet?.escrow_balance)}</strong><small>{t("admin.finance.escrow.hint")}</small></div>
                        </div>
                        <div className="admin-subsection">
                            <div className="admin-section-head"><div><h2>{t("admin.finance.payments.title")}</h2></div></div>
                            <div className="admin-finance-status-grid">{(analytics?.payments || []).map((item) => <div key={item.status} className="admin-finance-status"><span>{labelFor("admin.paymentStatus.", item.status)}</span><strong>{item.count}</strong><small>{money(item.amount)}</small></div>)}</div>
                        </div>
                        <div className="admin-subsection">
                            <div className="admin-section-head"><div><h2>{t("admin.finance.transactions.title")}</h2></div></div>
                            <div className="admin-table-wrap">
                                <table className="admin-table">
                                    <thead><tr><th>ID</th><th>{t("admin.col.user")}</th><th>{t("admin.col.type")}</th><th>{t("admin.col.amount")}</th><th>{t("admin.col.balanceAfter")}</th><th>{t("admin.col.description")}</th><th>{t("admin.col.date")}</th></tr></thead>
                                    <tbody>{(finance?.transactions || []).slice(0, 40).map((item) => <tr key={item.id}><td>#{item.id}</td><td>@{item.username}</td><td><span className="admin-badge neutral">{labelFor("admin.txType.", item.type)}</span></td><td className={Number(item.amount) >= 0 ? "admin-amount-positive" : "admin-amount-negative"}>{Number(item.amount) >= 0 ? "+" : ""}{money(item.amount)}</td><td>{money(item.balance_after)}</td><td>{item.description}</td><td>{item.created_at || "—"}</td></tr>)}</tbody>
                                </table>
                            </div>
                            {!finance?.transactions?.length && <div className="empty-state">{t("admin.finance.transactions.empty")}</div>}
                        </div>
                    </div>
                )}

                {data && tab === "withdrawals" && (
                    <AdminWithdrawals
                        token={token}
                        currentUserId={user?.id}
                        onNotice={showWithdrawalNotice}
                        onPendingCount={setPendingWithdrawals}
                    />
                )}

                {data && tab === "ratings" && (
                    <div className="admin-section">
                        <div className="admin-filters"><input className="input" placeholder={t("admin.ratings.searchPlaceholder")} value={ratingQuery} onChange={(e) => { setRatingPage(1); setRatingQuery(e.target.value) }} /></div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.job")}</th><th>{t("admin.col.from")}</th><th>{t("admin.col.to")}</th><th>{t("admin.col.rating")}</th><th>{t("admin.col.comment")}</th><th>{t("admin.col.actions")}</th></tr></thead>
                                <tbody>{ratings.page.map((item) => <tr key={item.id}><td>#{item.id}</td><td>#{item.job_id}</td><td>@{item.from_username || "—"}</td><td>@{item.to_username || "—"}</td><td><strong>{item.score}/10</strong></td><td>{item.comment || "—"}</td><td><button className="btn btn-danger admin-small-btn" onClick={() => deleteRating(item)}>{t("admin.delete")}</button></td></tr>)}</tbody>
                            </table>
                        </div>
                        {!ratings.page.length && <div className="empty-state">{t("admin.ratings.empty")}</div>}
                        <Pager page={ratings.current} pages={ratings.pages} total={ratings.all.length} onChange={setRatingPage} />
                    </div>
                )}

                {data && tab === "audit" && (
                    <div className="admin-section">
                        <div className="admin-filters"><input className="input" placeholder={t("admin.audit.searchPlaceholder")} onChange={(e) => { setAuditPage(1); loadAudit(1, e.target.value) }} /></div>
                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead><tr><th>ID</th><th>{t("admin.col.admin")}</th><th>{t("admin.col.action")}</th><th>{t("admin.col.target")}</th><th>{t("admin.col.details")}</th><th>{t("admin.col.date")}</th></tr></thead>
                                <tbody>{(audit?.items || []).map((item) => <tr key={item.id}><td>#{item.id}</td><td>@{item.admin_username || "—"}</td><td><strong>{labelFor("admin.auditAction.", item.action)}</strong><small>{item.action}</small></td><td>{item.target_type ? labelFor("admin.auditTarget.", item.target_type) : "—"}{item.target_id ? " #" + item.target_id : ""}</td><td>{item.details || "—"}</td><td>{item.created_at || "—"}</td></tr>)}</tbody>
                            </table>
                        </div>
                        {!audit?.items?.length && <div className="empty-state">{t("admin.audit.empty")}</div>}
                        <Pager page={auditPage} pages={audit?.pages || 1} total={audit?.total || 0} onChange={(p) => { setAuditPage(p); loadAudit(p) }} />
                    </div>
                )}

                {data && tab === "settings" && (
                    <div className="admin-settings-grid">
                        <div className="card admin-setting-card">
                            <div className="admin-section-head"><div><h2>{t("admin.settings.commission.title")}</h2><p className="muted">{t("admin.settings.commission.hint")}</p></div></div>
                            <form onSubmit={saveCommission} className="admin-setting-form">
                                <label className="field"><span>{t("admin.settings.commission.label")}</span><input className="input" type="number" min="0" max="100" step="0.01" value={commissionPercent} onChange={(e) => setCommissionPercent(e.target.value)} /></label>
                                <div className="admin-setting-preview"><span>{t("admin.settings.commission.current")}</span><strong>{Number(commissionPercent || 0).toLocaleString(getLocale())}%</strong></div>
                                <div className="notice" style={{ gridColumn: "1 / -1" }}>{t("admin.settings.commission.note")}</div>
                                <button className="btn btn-primary" type="submit">{t("admin.save")}</button>
                            </form>
                        </div>
                        <div className="card admin-setting-card">
                            <div className="admin-section-head"><div><h2>{t("admin.settings.security.title")}</h2></div></div>
                            <div className="admin-setting-list"><div><span>{t("admin.settings.security.adminApi")}</span><strong>{t("admin.settings.security.on")}</strong></div><div><span>{t("admin.settings.security.auditLog")}</span><strong>{t("admin.settings.security.on")}</strong></div><div><span>{t("admin.settings.security.tokens")}</span><strong>{t("admin.settings.security.on")}</strong></div><div><span>{t("admin.settings.security.userBlocking")}</span><strong>{t("admin.settings.security.on")}</strong></div><div><span>{t("admin.settings.security.reports")}</span><strong>{t("admin.settings.security.on")}</strong></div></div>
                        </div>
                    </div>
                )}
            </div>

            {moderatingUser && (
                <div className="admin-modal-backdrop" onClick={() => setModeratingUser(null)}>
                    <div className="card admin-modal admin-moderation-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-head">
                            <div><span className="admin-search-eyebrow">{t("admin.moderation.eyebrow")}</span><h3>@{moderatingUser.username}</h3><p>{t("admin.moderation.subtitle", { id: moderatingUser.id })}</p></div>
                            <button className="admin-modal-close" onClick={() => setModeratingUser(null)} aria-label={t("admin.close")}><Icon name="x" size={18} /></button>
                        </div>
                        <div className="admin-moderation-body">
                            <div>
                                <div className="admin-subtitle-row"><strong>{t("admin.moderation.history")}</strong><span>{t("admin.moderation.activeCount", { count: userBlocks.filter((x) => x.active).length })}</span></div>
                                <div className="admin-user-block-list">
                                    {userBlocks.map((block) => <div className="admin-user-block" key={block.id}>
                                        <div><span className={"admin-badge " + (block.active ? "danger" : "neutral")}>{blockLabel(block.block_type)}</span><strong>#{block.id}</strong></div>
                                        <p>{block.reason}</p>
                                        <small>{block.created_at || "—"} · {block.expires_at ? t("admin.endsAt", { date: block.expires_at }) : t("admin.noEndDate")} · @{block.created_by_username || "admin"}</small>
                                        {block.active && <button className="btn btn-secondary admin-small-btn" onClick={() => liftBlock(block)}>{t("admin.moderation.lift")}</button>}
                                    </div>)}
                                    {!userBlocks.length && <div className="empty-state">{t("admin.moderation.empty")}</div>}
                                </div>
                            </div>
                            <form className="admin-user-form admin-create-block-form" onSubmit={createUserBlock}>
                                <div className="admin-subtitle-row"><strong>{t("admin.moderation.newTitle")}</strong><span>{t("admin.moderation.reasonRequired")}</span></div>
                                <label>{t("admin.col.blockType")}<select className="select" value={blockForm.block_type} onChange={(e) => setBlockForm({ ...blockForm, block_type: e.target.value })}>{BLOCK_TYPES.map((key) => <option key={key} value={key}>{t("admin.blockType." + key)}</option>)}</select></label>
                                <label>{t("admin.moderation.duration")}<select className="select" value={blockForm.duration_minutes} onChange={(e) => setBlockForm({ ...blockForm, duration_minutes: e.target.value })}><option value="60">{t("admin.duration.hours", { count: 1 })}</option><option value="360">{t("admin.duration.hours", { count: 6 })}</option><option value="1440">{t("admin.duration.days", { count: 1 })}</option><option value="10080">{t("admin.duration.days", { count: 7 })}</option><option value="43200">{t("admin.duration.days", { count: 30 })}</option><option value="">{t("admin.noEndDate")}</option></select></label>
                                <label>{t("admin.col.reason")}<textarea className="input admin-textarea" maxLength="2000" value={blockForm.reason} onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })} placeholder={t("admin.moderation.reasonPlaceholder")} /></label>
                                <button className="btn btn-danger" type="submit" disabled={!blockForm.reason.trim()}>{t("admin.moderation.submit")}</button>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {reviewingAppeal && (
                <div className="admin-modal-backdrop" onClick={() => setReviewingAppeal(null)}>
                    <div className="card admin-modal appeal-review-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-head"><div><span className="admin-search-eyebrow">{t("admin.review.eyebrow", { id: reviewingAppeal.id })}</span><h3>@{reviewingAppeal.username}</h3><p>{blockLabel(reviewingAppeal.block_type, reviewingAppeal.block_label)} · {t("admin.appeals.blockRef", { id: reviewingAppeal.block_id })}</p></div><button className="admin-modal-close" onClick={() => setReviewingAppeal(null)} aria-label={t("admin.close")}><Icon name="x" size={18} /></button></div>
                        <div className="admin-appeal-detail">
                            <div><span>{t("admin.col.blockReason")}</span><p>{reviewingAppeal.block_reason}</p></div>
                            <div><span>{t("admin.col.appealText")}</span><p>{reviewingAppeal.appeal_text}</p></div>
                            <div className="admin-appeal-meta"><span>{t("admin.review.sentAt", { date: reviewingAppeal.created_at || "—" })}</span><span>{reviewingAppeal.expires_at ? t("admin.review.blockEnds", { date: reviewingAppeal.expires_at }) : t("admin.review.blockNoEnd")}</span></div>
                        </div>
                        <form className="admin-user-form" onSubmit={submitAppealReview}>
                            <label>{t("admin.review.decision")}<select className="select" value={appealReviewForm.status} disabled={appealClosed} onChange={(e) => setAppealReviewForm({ ...appealReviewForm, status: e.target.value })}><option value="reviewing">{t("admin.appealStatus.reviewing")}</option><option value="approved">{t("admin.review.approve")}</option><option value="rejected">{t("admin.review.reject")}</option></select></label>
                            <label>{t("admin.review.response")}<textarea className="input admin-textarea" maxLength="3000" value={appealReviewForm.admin_response} onChange={(e) => setAppealReviewForm({ ...appealReviewForm, admin_response: e.target.value })} placeholder={t("admin.review.responsePlaceholder")} /></label>
                            <div className="admin-modal-actions"><button type="button" className="btn btn-secondary" onClick={() => setReviewingAppeal(null)}>{t("admin.close")}</button><button type="submit" className="btn btn-primary" disabled={appealClosed}>{t("admin.review.save")}</button></div>
                        </form>
                    </div>
                </div>
            )}

            {editingUser && (
                <div className="admin-modal-backdrop" onClick={() => setEditingUser(null)}>
                    <div className="card admin-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-head"><div><h3>{t("admin.editUser.title")}</h3><p>@{editingUser.username}</p></div><button className="admin-modal-close" onClick={() => setEditingUser(null)} aria-label={t("admin.close")}><Icon name="x" size={18} /></button></div>
                        <form onSubmit={saveUser} className="admin-user-form">
                            <div className="admin-form-grid">
                                <label>{t("admin.editUser.username")}<input className="input" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} /></label>
                                <label>{t("admin.editUser.email")}<input className="input" type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></label>
                                <label>{t("admin.editUser.firstName")}<input className="input" value={userForm.first_name} onChange={(e) => setUserForm({ ...userForm, first_name: e.target.value })} /></label>
                                <label>{t("admin.editUser.lastName")}<input className="input" value={userForm.last_name} onChange={(e) => setUserForm({ ...userForm, last_name: e.target.value })} /></label>
                                <label>{t("admin.editUser.birthday")}<input className="input" value={userForm.birthday} onChange={(e) => setUserForm({ ...userForm, birthday: e.target.value })} /></label>
                                <label>{t("admin.editUser.newPassword")}<input className="input" type="password" placeholder={t("admin.editUser.passwordPlaceholder")} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} /></label>
                            </div>
                            <label>{t("admin.editUser.bio")}<textarea className="input admin-textarea" value={userForm.bio} onChange={(e) => setUserForm({ ...userForm, bio: e.target.value })} /></label>
                            <label>{t("admin.editUser.skills")}<textarea className="input admin-textarea" value={userForm.skills} onChange={(e) => setUserForm({ ...userForm, skills: e.target.value })} /></label>
                            <div className="admin-modal-actions"><button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>{t("admin.cancel")}</button><button type="submit" className="btn btn-primary">{t("admin.save")}</button></div>
                        </form>
                    </div>
                </div>
            )}
        </AppLayout>
    )
}
