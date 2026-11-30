import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { ImageViewer, JobCardImage, JobImageGallery } from "../components/JobImages"
import { revealOnNarrowScreen } from "../mobile"
import EditedChip from "../components/EditedChip"
import DeadlineChip from "../components/DeadlineChip"

function formatTimeAgo(dateString) {
    if (!dateString) return "Vaqt noma'lum"

    const created = new Date(String(dateString).replace(" ", "T"))
    if (Number.isNaN(created.getTime())) return "Vaqt noma'lum"

    const seconds = Math.max(0, Math.floor((Date.now() - created.getTime()) / 1000))
    if (seconds < 60) return "Hozirgina"

    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes} daqiqa oldin`

    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} soat oldin`

    const days = Math.floor(hours / 24)
    if (days < 7) return `${days} kun oldin`

    const weeks = Math.floor(days / 7)
    if (days < 30) return `${weeks} hafta oldin`

    const months = Math.floor(days / 30)
    if (days < 365) return `${months} oy oldin`

    const years = Math.floor(days / 365)
    return `${years} yil oldin`
}

export default function Dashboard() {
    const [jobs, setJobs] = useState([])
    const [services, setServices] = useState([])
    // Messages are stored with the job id they belong to (never shown for another job).
    const [messageState, setMessageState] = useState({ jobId: null, items: [] })
    // The job the user picked; until then the first job is shown.
    const [pickedJob, setPickedJob] = useState(null)
    // Bumped after each reload so the open job's messages are fetched again.
    const [refreshKey, setRefreshKey] = useState(0)
    const [search, setSearch] = useState("")
    const [notice, setNotice] = useState("")
    const [noticeType, setNoticeType] = useState("ok")
    const [pageSize, setPageSize] = useState(10)
    const [currentPage, setCurrentPage] = useState(1)
    const [reportJobId, setReportJobId] = useState(null)
    const [reportReason, setReportReason] = useState("")
    const [reportDetails, setReportDetails] = useState("")
    const [proposalModalJob, setProposalModalJob] = useState(null)
    const [proposalModalExisting, setProposalModalExisting] = useState(null)
    const [proposalPrice, setProposalPrice] = useState("")
    const [proposalDeadline, setProposalDeadline] = useState("")
    const [proposalMessage, setProposalMessage] = useState("")
    const [proposalSubmitting, setProposalSubmitting] = useState(false)
    const [proposalModalLoading, setProposalModalLoading] = useState(false)
    const token = localStorage.getItem("token") || ""
    const user = JSON.parse(localStorage.getItem("user") || localStorage.getItem("foydalanuvchi") || "null")
    const navigate = useNavigate()
    const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")


    const serviceMap = useMemo(
        () => Object.fromEntries(services.map((service) => [String(service.id), service.name])),
        [services]
    )

    // Only sets state after the requests finish, so it is safe to call from an effect.
    const load = useCallback(async () => {
        const [jobResult, serviceResult, profileResult] = await Promise.all([
            api("/jobs", { token }),
            api("/services", { token }),
            api("/profile", { token })
        ])

        if (Array.isArray(jobResult)) setJobs(jobResult)
        if (Array.isArray(serviceResult)) setServices(serviceResult)

        if (profileResult?.id) {
            localStorage.setItem("foydalanuvchi", JSON.stringify(profileResult))
        }
        setRefreshKey((key) => key + 1)
    }, [token])

    const openChatAttachment = async (url) => {
        try {
            const response = await fetch(API_BASE + url, {
                headers: { Authorization: `Bearer ${token}` }
            })
            if (!response.ok) throw new Error("Faylni ochib bo‘lmadi")
            const blob = await response.blob()
            const objectUrl = URL.createObjectURL(blob)
            window.open(objectUrl, "_blank", "noopener,noreferrer")
            setTimeout(() => URL.revokeObjectURL(objectUrl), 60000)
        } catch (error) {
            setNoticeType("warn")
            setNotice(error.message || "Faylni ochib bo‘lmadi")
        }
    }

    useEffect(() => {
        const loadOnMount = async () => {
            await load()
        }
        loadOnMount()
    }, [load])

    // Prefer the fresh copy from the latest list so status changes show immediately.
    const selectedJob = pickedJob
        ? jobs.find((job) => Number(job.id) === Number(pickedJob.id)) || pickedJob
        : jobs[0] || null
    const selectedJobId = selectedJob?.id ?? null
    const isParticipant = Boolean(selectedJob) && (
        String(selectedJob.user_id) === String(user?.id) ||
        String(selectedJob.worker_id) === String(user?.id)
    )
    const messages = isParticipant && messageState.jobId === selectedJobId ? messageState.items : []

    useEffect(() => {
        if (selectedJobId === null || !isParticipant) return undefined
        let cancelled = false
        const loadMessages = async () => {
            const result = await api(`/messages/${selectedJobId}`, { token })
            if (!cancelled) setMessageState({ jobId: selectedJobId, items: Array.isArray(result) ? result : [] })
        }
        loadMessages()
        return () => {
            cancelled = true
        }
    }, [selectedJobId, isParticipant, token, refreshKey])

    const selectJob = (job) => {
        setPickedJob(job)
        revealOnNarrowScreen(".dashboard-job-details", 700)
    }

    const openProposalModal = async (job) => {
        if (!job?.id || String(job.user_id) === String(user?.id) || job.worker_id != null || String(job.status).toLowerCase() !== "active") return
        setProposalModalJob(job)
        setProposalModalExisting(null)
        setProposalPrice(String(job.price ?? ""))
        setProposalDeadline("")
        setProposalMessage("")
        setProposalModalLoading(true)

        const result = await api(`/jobs/${job.id}/proposals`, { token })
        const ownProposal = Array.isArray(result)
            ? result.find((item) => String(item.worker_id) === String(user?.id) && item.status === "pending")
            : null
        if (ownProposal) {
            setProposalModalExisting(ownProposal)
            setProposalPrice(String(ownProposal.price ?? job.price ?? ""))
            setProposalDeadline(ownProposal.deadline || "")
            setProposalMessage(ownProposal.message || "")
        }
        setProposalModalLoading(false)
    }

    const submitProposal = async (event) => {
        event.preventDefault()
        if (!proposalModalJob || proposalSubmitting) return

        const price = Number(proposalPrice)
        if (!Number.isFinite(price) || price <= 0) {
            setNoticeType("warn")
            setNotice("Taklif narxini to‘g‘ri kiriting.")
            return
        }
        if (!proposalDeadline.trim()) {
            setNoticeType("warn")
            setNotice("Taklif muddatini kiriting.")
            return
        }

        setProposalSubmitting(true)
        try {
            const result = proposalModalExisting
                ? await api(`/proposals/${proposalModalExisting.id}`, {
                    method: "PATCH",
                    token,
                    body: { action: "edit", price, deadline: proposalDeadline.trim(), message: proposalMessage.trim() }
                })
                : await api(`/jobs/${proposalModalJob.id}/proposals`, {
                    method: "POST",
                    token,
                    body: { price, deadline: proposalDeadline.trim(), message: proposalMessage.trim() }
                })

            if (result?.ok) {
                setNoticeType("ok")
                setNotice(proposalModalExisting ? "Taklif yangilandi." : "Taklif muvaffaqiyatli yuborildi.")
                setProposalModalJob(null)
                setProposalModalExisting(null)
                await load()
            } else {
                setNoticeType("warn")
                setNotice(result?.msg || "Taklif yuborilmadi.")
            }
        } finally {
            setProposalSubmitting(false)
        }
    }

    const acceptJob = async (job) => {
        const result = await api("/accept_job", {
            method: "POST",
            body: { job_id: job.id },
            token
        })
        const accepted = result?.msg === "ok"
        setNoticeType(accepted ? "ok" : "warn")
        setNotice(accepted ? "Ish qabul qilindi" : (result?.msg || "Xato"))
        load()
    }

    // Ish beruvchi uchun finish funksiyasi
    const finishJobSeeker = async (job) => {
        const result = await api("/finish_job", {
            method: "POST",
            body: { job_id: job.id },
            token
        })
        const waiting = result?.msg === "waiting"
        const completed = result?.msg === "ok"
        setNoticeType((waiting || completed) ? "ok" : "warn")
        setNotice(
            completed
                ? "Ish yakunlandi. To‘lov bajaruvchiga o‘tkazildi."
                : waiting
                    ? "Siz ishni yakunladingiz. Ikkinchi tomonning ham «Yakunlash» tugmasini bosishini kuting."
                    : (result?.msg || "Xato")
        )
        load()
    }

    const cancelWorker = async (job) => {
        const workerName = ((job.worker_first || "") + " " + (job.worker_last || "")).trim() || job.worker_username || "bajaruvchi"
        const confirmed = window.confirm(
            '"' + job.title + '" ishidan "' + workerName + '"ni olib tashlamoqchimisiz? Ish yana barcha foydalanuvchilar uchun ochiladi.'
        )
        if (!confirmed) return

        const result = await api("/cancel_worker", {
            method: "POST",
            body: { job_id: job.id },
            token
        })
        const cancelled = result?.msg === "ok"
        setNoticeType(cancelled ? "ok" : "warn")
        setNotice(
            cancelled
                ? "Bajaruvchi bekor qilindi. Ish yana barcha uchun ochiq."
                : (result?.msg || "Xatolik yuz berdi")
        )
        load()
    }

    const filtered = useMemo(() => {
        return jobs.filter((job) => {
            const text = `${job.title || ""} ${job.description || ""} ${job.location || ""}`.toLowerCase()
            return text.includes(search.toLowerCase())
        })
    }, [jobs, search])

    // Changing the search or page size goes back to page 1 (adjusting state during render).
    const filterKey = JSON.stringify([search, pageSize])
    const [pageFilterKey, setPageFilterKey] = useState(filterKey)
    if (pageFilterKey !== filterKey) {
        setPageFilterKey(filterKey)
        setCurrentPage(1)
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
    const page = Math.min(currentPage, totalPages)
    const pagedJobs = useMemo(() => {
        const start = (page - 1) * pageSize
        return filtered.slice(start, start + pageSize)
    }, [filtered, page, pageSize])

    const submitReport = async (job) => {
        const reportedUserId = String(job.user_id) === String(user?.id) ? job.worker_id : job.user_id
        if (!reportedUserId) {
            setNoticeType("warn")
            setNotice("Shikoyat qilish uchun ishda boshqa ishtirokchi bo‘lishi kerak.")
            return
        }
        if (!reportReason) {
            setNoticeType("warn")
            setNotice("Shikoyat sababini tanlang.")
            return
        }
        const result = await api("/report", {
            method: "POST",
            body: { job_id: job.id, reported_user_id: Number(reportedUserId), reason: reportReason, details: reportDetails.trim() },
            token
        })
        if (result?.msg === "Shikoyatingiz qabul qilindi.") {
            setNoticeType("ok")
            setNotice("Shikoyatingiz yuborildi.")
            setReportJobId(null)
            setReportReason("")
            setReportDetails("")
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || "Shikoyat yuborishda xatolik yuz berdi.")
        }
    }

    
    return (
        <AppLayout
            title="Boshqaruv paneli"
            subtitle={`Xush kelibsiz, ${user?.first_name || user?.username || "foydalanuvchi"}!`}
        >
            {notice && <div className={`notice ${noticeType === "ok" ? "ok" : "warn"}`} style={{ marginBottom: 16 }}>{notice}</div>}

            <div className="stat-grid" style={{ marginBottom: 18 }}>
                <div className="stat-card">
                    <div className="stat-card-icon">01</div>
                    <div className="stat-card-kicker">Ish maydoni</div>
                    <div className="stat-label">Faol ishlar</div>
                    <div className="stat-value">{jobs.filter((job) => String(job.status || "").trim().toLowerCase() === "active").length}</div>
                </div>
                <div className="stat-card">
                    <div className="stat-card-icon">02</div>
                    <div className="stat-card-kicker">Katalog</div>
                    <div className="stat-label">Xizmatlar</div>
                    <div className="stat-value">{services.length}</div>
                </div>
                <div className="stat-card">
                    <div className="stat-card-icon">03</div>
                    <div className="stat-card-kicker">Platform</div>
                    <div className="stat-label">Tizim rejimi</div>
                    <div className="stat-value" style={{ fontSize: 22 }}>
                        Ko‘p yo‘nalishli bitta profil
                    </div>
                </div>
            </div>

            <div className="dashboard-workspace">
                <section className="card">
                    <div className="section-toolbar" style={{ marginBottom: 16 }}>
                        <div className="page-head">
                            <h2 style={{ margin: 0 }}>Mening ish maydonim</h2>
                            <p className="muted" style={{ margin: 0 }}>
                                Faol e’lonlar hamda siz yaratgan yoki qabul qilgan ishlar shu yerda ko‘rinadi.
                            </p>
                        </div>
                        <div className="actions">
                            <input
                                className="input"
                                style={{ minWidth: 220 }}
                                placeholder="Qidirish..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                            <button className="btn btn-primary" onClick={() => navigate("/create")}>
                                Ish yaratish
                            </button>
                        </div>
                    </div>

                    <div className="job-grid dashboard-job-grid">
                        {pagedJobs.map((job) => {
                            const status = String(job.status || "").trim().toLowerCase()
                            const isMyJob = String(job.user_id) === String(user?.id)
                            const isIAccepted = String(job.worker_id) === String(user?.id)
                            const isParticipant = isMyJob || isIAccepted
                            const canAccept = status === "active" && !isMyJob && job.worker_id == null
                            const canBid = canAccept
                            const canFinish = status === "accepted" && ((isMyJob && !job.owner_finished) || (isIAccepted && !job.worker_finished))
                            const statusLabel = {
                                active: "Faol",
                                payment_pending: "To‘lov kutilmoqda",
                                accepted: "Qabul qilingan",
                                pending_finish: "Tasdiqlash kutilmoqda",
                                finished: "Yakunlangan"
                            }[status] || status

                            return (
                                <article
                                    key={job.id}
                                     className={`card job-card ${selectedJob?.id === job.id ? "selected" : ""}`}
                                    style={{ cursor: "pointer" }}
                                    onClick={() => selectJob(job)}
                                >
                                    <JobCardImage job={job} />
                                    <h3 className="job-title">{job.title}</h3>
                                    <p className="job-desc">{job.description || "Tavsif kiritilmagan"}</p>
                                    <div className="meta" style={{ marginBottom: 12 }}>
                                        <span className="chip job-time-chip">{formatTimeAgo(job.created_at)}</span>
                                        <DeadlineChip deadline={job.deadline} />
                                        <EditedChip editedAt={job.edited_at} />
                                        <span className="chip">Narx: {job.price != null ? Number(job.price).toLocaleString("uz-UZ") : "-"} {job.currency || "UZS"}</span>
                                        <span className="chip">Manzil: {job.location || "-"}</span>
                                        <span className="chip job-service-chip">Xizmat: {job.service_name || serviceMap[String(job.service_id)] || job.service_id || "Noma’lum"}</span>
                                        <span className={`chip status-chip status-${status}`}><span className="status-dot" />{statusLabel}</span>
                                        <span className="chip">{job.created_at || "Sana noma’lum"}</span>
                                        <span className="chip job-worker-chip">Bajaruvchi: {job.worker_id ? (
                                            <button type="button" className="profile-link-button" onClick={(e) => { e.stopPropagation(); navigate(`/profiles/${job.worker_username}`) }}>
                                                {((job.worker_first || "") + " " + (job.worker_last || "")).trim() || job.worker_username}
                                            </button>
                                        ) : "Hali qabul qilinmagan"}</span>
                                    </div>

                                    <div className="actions">
                                        {isParticipant && (
                                            <button
                                                className="btn btn-secondary"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    navigate(`/chat/${job.id}`, { state: { job } })
                                                }}
                                            >
                                                Suhbat
                                            </button>
                                        )}
                                        {isParticipant && status === "finished" && (
                                            <button
                                                className="btn btn-secondary"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    navigate(`/rating/${job.id}`, { state: { job } })
                                                }}
                                            >
                                                Baho
                                            </button>
                                        )}

                                        {/* --- ACCEPT TUGMASI (Mening ishim bo'lmaganda hamma uchun) --- */}
                                        {canBid && (
                                            <>
                                                <button
                                                    className="btn btn-primary"
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        openProposalModal(job)
                                                    }}
                                                >
                                                    Taklif yuborish
                                                </button>
                                                {Number(job.proposal_count || 0) > 0 && <span className="muted" style={{ alignSelf: "center" }}>{job.proposal_count} ta taklif mavjud</span>}
                                                <button
                                                    className="btn btn-secondary"
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        acceptJob(job)
                                                    }}
                                                >
                                                    Tezkor qabul qilish
                                                </button>
                                            </>
                                        )}

                                        {isParticipant && job.worker_id != null && ["accepted", "pending_finish"].includes(status) && (
                                            <button className="btn btn-secondary" onClick={(e) => { e.stopPropagation(); setReportJobId(reportJobId === job.id ? null : job.id) }}>⚑ Shikoyat</button>
                                        )}
                                        {isMyJob && status === "payment_pending" && (
                                            <button className="btn btn-primary" onClick={(e) => { e.stopPropagation(); navigate(`/payments/job/${job.id}`) }}>To‘lovni amalga oshirish</button>
                                        )}

                                        {reportJobId === job.id && (
                                            <div className="report-panel">
                                                <strong>{isMyJob ? "Ishchi haqida shikoyat" : "Ish egasi haqida shikoyat"}</strong>
                                                <select className="select" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
                                                    <option value="">Sababni tanlang</option>
                                                    <option value="Firibgarlik yoki aldov">Firibgarlik yoki aldov</option>
                                                    <option value="Noto‘g‘ri yoki yolg‘on e’lon">Noto‘g‘ri yoki yolg‘on e’lon</option>
                                                    <option value="Haqorat yoki nomaqbul xatti-harakat">Haqorat yoki nomaqbul xatti-harakat</option>
                                                    <option value="Spam">Spam</option>
                                                    <option value="Boshqa">Boshqa</option>
                                                </select>
                                                <textarea className="textarea" maxLength={2000} placeholder="Qo‘shimcha tafsilot..." value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
                                                <div className="actions">
                                                    <button type="button" className="btn btn-danger" disabled={!reportReason} onClick={(e) => { e.stopPropagation(); submitReport(job) }}>Yuborish</button>
                                                    <button type="button" className="btn btn-secondary" onClick={(e) => { e.stopPropagation(); setReportJobId(null) }}>Bekor qilish</button>
                                                </div>
                                            </div>
                                        )}
                                        {/* --- SIZ QABUL QILGANSIS CHIP --- */}
                                        {isIAccepted && status === "accepted" && (
                                            <span className="chip" style={{ background: "rgba(34, 197, 94, 0.2)", color: "#4ade80" }}>
                                                Qabul qilgansiz
                                            </span>
                                        )}

                                        {/* --- ISHCHINI BEKOR QILISH (Ish beruvchi uchun) --- */}
                                        {isMyJob && canFinish && (
                                            <button
                                                className="btn btn-warn"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    cancelWorker(job)
                                                }}
                                            >
                                                Ishchini almashtirish
                                            </button>
                                        )}

                                        {/* --- FINISH TUGMASI (Ish beruvchi uchun) --- */}
                                        {isMyJob && canFinish && (
                                            <button
                                                className="btn btn-success"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    finishJobSeeker(job)
                                                }}
                                            >
                                                Yakunlash
                                            </button>
                                        )}

                                        {/* --- FINISH TUGMASI (Bajaruvchi uchun) --- */}
                                        {isIAccepted && canFinish && (
                                            <button
                                                className="btn btn-success"
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    finishJobSeeker(job)
                                                }}
                                            >
                                                Yakunlash
                                            </button>
                                        )}

                                        {isParticipant && status === "accepted" && (job.owner_finished || job.worker_finished) && (
                                            <span className="chip">
                                                Ikkinchi tomonning yakunlashini kutmoqda
                                            </span>
                                        )}
                                    </div>
                                </article>
                            )
                        })}

                        {!filtered.length && <div className="empty-state">Hozircha ishlar yo‘q.</div>}
                    </div>

                    {filtered.length > 0 && (
                        <div className="jobs-pagination">
                            <div className="jobs-page-size">
                                <span>Bir sahifada</span>
                                <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                                    <option value="5">5 ta</option>
                                    <option value="10">10 ta</option>
                                    <option value="20">20 ta</option>
                                    <option value="50">50 ta</option>
                                </select>
                                <span>job</span>
                            </div>
                            <div className="jobs-page-controls">
                                <button className="btn btn-secondary" disabled={page === 1} onClick={() => setCurrentPage(Math.max(1, page - 1))}>‹</button>
                                <input
                                    className="input jobs-page-number"
                                    type="number"
                                    min="1"
                                    max={totalPages}
                                    value={page}
                                    aria-label="Sahifa raqami"
                                    onChange={(e) => {
                                        const next = Number(e.target.value)
                                        if (Number.isFinite(next)) setCurrentPage(Math.min(totalPages, Math.max(1, next)))
                                    }}
                                />
                                <span className="jobs-page-total">/ {totalPages}</span>
                                <button className="btn btn-secondary" disabled={page === totalPages} onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}>›</button>
                            </div>
                        </div>
                    )}
                </section>

                <div className="dashboard-side">
                <aside className="card dashboard-job-details">
                    <div className="dashboard-panel-head">
                        <div>
                            <span className="profile-eyebrow">ISH MA'LUMOTI</span>
                            <h2>To‘liq ma’lumot</h2>
                            <p>Tanlangan jobning barcha asosiy ma’lumotlari.</p>
                        </div>
                    </div>

                    {selectedJob ? (
                        <div className="dashboard-job-detail-body">
                            <div>
                                <span className="helper">NOMI</span>
                                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                                    <h2 className="dashboard-job-detail-title" style={{ marginBottom: 0 }}>{selectedJob.title}</h2>
                                    {String(selectedJob.user_id) === String(user?.id) && String(selectedJob.status || "").toLowerCase() === "active" && (
                                        <button type="button" className="btn btn-secondary" onClick={() => navigate(`/jobs/${selectedJob.id}/edit`)}>
                                            ✎ Tahrirlash
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="dashboard-job-detail-section">
                                <span className="helper">TAVSIF</span>
                                <p>{selectedJob.description || "Tavsif kiritilmagan."}</p>
                                <JobImageGallery images={selectedJob.images} />
                            </div>
                            <div className="dashboard-job-detail-facts">
                                <div><span>Narx</span><strong>{selectedJob.price != null ? Number(selectedJob.price).toLocaleString("uz-UZ") : "-"} {selectedJob.currency || "UZS"}</strong></div>
                                <div><span>Joylashuv</span><strong>{selectedJob.location || "—"}</strong></div>
                                <div><span>Soha</span><strong>{selectedJob.service_name || serviceMap[String(selectedJob.service_id)] || "Noma’lum"}</strong></div>
                                <div><span>Yaratilgan</span><strong>{selectedJob.created_at || "—"}</strong></div>
                                {selectedJob.deadline && <div><span>Muddat</span><strong>{selectedJob.deadline} <DeadlineChip deadline={selectedJob.deadline} /></strong></div>}
                                {selectedJob.edited_at && <div><span>Tahrirlangan</span><strong>{selectedJob.edited_at}</strong></div>}
                                <div><span>Holat</span><strong>{({ active: "Faol", payment_pending: "To‘lov kutilmoqda", accepted: "Qabul qilingan", pending_finish: "Tasdiqlash kutilmoqda", finished: "Yakunlangan" }[String(selectedJob.status || "").toLowerCase()] || selectedJob.status || "—")}</strong></div>
                                <div>
                                    <span>Yaratuvchi</span>
                                    <strong>
                                        {selectedJob.creator_username ? (
                                            <button
                                                type="button"
                                                className="profile-link-button"
                                                onClick={() => navigate(`/profiles/${selectedJob.creator_username}`)}
                                            >
                                                {((selectedJob.creator_first || "") + " " + (selectedJob.creator_last || "")).trim() || selectedJob.creator_username}
                                            </button>
                                        ) : "Noma’lum"}
                                    </strong>
                                </div>
                                <div>
                                    <span>Bajaruvchi</span>
                                    <strong>
                                        {selectedJob.worker_id ? (
                                            <button
                                                type="button"
                                                className="profile-link-button"
                                                onClick={() => selectedJob.worker_username && navigate(`/profiles/${selectedJob.worker_username}`)}
                                            >
                                                {((selectedJob.worker_first || "") + " " + (selectedJob.worker_last || "")).trim() || selectedJob.worker_username}
                                            </button>
                                        ) : "Hali qabul qilinmagan"}
                                    </strong>
                                </div>
                                {String(selectedJob.status || "").toLowerCase() === "accepted" && (
                                    <>
                                        <div>
                                            <span>Yaratuvchi yakunladi</span>
                                            <strong>{selectedJob.owner_finished ? "Ha" : "Yo‘q"}</strong>
                                        </div>
                                        <div>
                                            <span>Bajaruvchi yakunladi</span>
                                            <strong>{selectedJob.worker_finished ? "Ha" : "Yo‘q"}</strong>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="empty-state">To‘liq ma’lumotni ko‘rish uchun job tanlang.</div>
                    )}
                </aside>

                <aside className="card chat-wrap">
                    <div className="section-toolbar" style={{ marginBottom: 0 }}>
                        <div className="page-head">
                            <h2 style={{ margin: 0 }}>Suhbat ko‘rinishi</h2>
                            <p className="muted" style={{ margin: 0 }}>
                                Tanlangan ish bo‘yicha oxirgi xabarlar.
                            </p>
                        </div>
                        <button
                            className="btn btn-secondary"
                            disabled={!selectedJob}
                            onClick={() => selectedJob && navigate(`/chat/${selectedJob.id}`, { state: { job: selectedJob } })}
                        >
                            Suhbatni ochish
                        </button>
                    </div>

                    {selectedJob ? (
                        <>

                            <div className="message-list">
                                {messages.map((message, index) => {
                                    const mine = String(message.sender_id) === String(user?.id)
                                    const messageDate = getMessageDateKey(message.sent_at)
                                    const previousDate = index > 0 ? getMessageDateKey(messages[index - 1].sent_at) : null
                                    const showDate = messageDate !== previousDate

                                    return (
                                        <div key={message.id || index}>
                                            {showDate && (
                                                <div className="chat-date-divider">
                                                    <span>{formatMessageDate(message.sent_at)}</span>
                                                </div>
                                            )}
                                            <div className={`dashboard-chat-message-row ${mine ? "mine" : "theirs"}`}>
                                                {!mine && (
                                                    message.sender_avatar_url ? (
                                                        <img
                                                            className="chat-avatar"
                                                            src={getAvatarSrc(message.sender_avatar_url, API_BASE)}
                                                            alt=""
                                                        />
                                                    ) : (
                                                        <div className="chat-avatar chat-avatar-fallback">
                                                            {getInitials(message.sender_name || "Foydalanuvchi")}
                                                        </div>
                                                    )
                                                )}
                                                <div className={`message ${mine ? "me" : "them"}`}>
                                                    <div className="message-meta">
                                                        {mine ? "Siz" : (message.sender_name || "Foydalanuvchi")} • {formatMessageTime(message.sent_at)}
                                                    </div>
                                                    {message.deleted && <div className="message-deleted">Xabar o‘chirildi</div>}
                                                    {message.message && <div>{message.message}</div>}
                                                    {message.attachment_url && (
                                                        <DashboardChatAttachment
                                                            url={message.attachment_url}
                                                            name={message.attachment_name || "Fayl"}
                                                            type={message.attachment_type || ""}
                                                            apiBase={API_BASE}
                                                            token={token}
                                                            onOpen={openChatAttachment}
                                                        />
                                                    )}
                                                </div>
                                                {mine && (
                                                    message.sender_avatar_url ? (
                                                        <img
                                                            className="chat-avatar"
                                                            src={getAvatarSrc(message.sender_avatar_url, API_BASE)}
                                                            alt=""
                                                        />
                                                    ) : (
                                                        <div className="chat-avatar chat-avatar-fallback">
                                                            {getInitials(user?.first_name && user?.last_name
                                                                ? `${user.first_name} ${user.last_name}`
                                                                : user?.username || "Siz")}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                                {!messages.length && <div className="empty-state">Hozircha xabar yo‘q.</div>}
                            </div>
                        </>
                    ) : (
                        <div className="empty-state">Suhbatni ko‘rish uchun ish tanlang.</div>
                    )}
                </aside>
                </div>
            </div>
        {proposalModalJob && (
            <div
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 1200,
                    background: "rgba(15, 23, 42, 0.58)",
                    display: "grid",
                    placeItems: "center",
                    padding: 18
                }}
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setProposalModalJob(null)
                }}
            >
                <div className="card" style={{ width: "min(560px, 100%)", margin: 0, maxHeight: "90vh", overflow: "auto" }}>
                    <div className="section-toolbar">
                        <div className="page-head">
                            <span className="profile-eyebrow">{proposalModalExisting ? "TAKLIFNI TAHRIRLASH" : "TAKLIF YUBORISH"}</span>
                            <h2>{proposalModalJob.title}</h2>
                            <p className="muted">{proposalModalExisting ? "Taklifingizdagi ma’lumotlarni yangilang." : "Narx, muddat va qisqa izohni kiriting."}</p>
                        </div>
                        <button className="btn btn-secondary" type="button" onClick={() => setProposalModalJob(null)}>×</button>
                    </div>
                    {proposalModalLoading ? (
                        <div className="empty-state" style={{ padding: 24 }}>Taklif ma’lumotlari yuklanmoqda...</div>
                    ) : (
                        <form onSubmit={submitProposal} className="form">
                            <label className="field">
                                <span>Taklif narxi (UZS)</span>
                                <input className="input" type="number" min="1" step="1" value={proposalPrice} onChange={(e) => setProposalPrice(e.target.value)} required />
                            </label>
                            <label className="field">
                                <span>Bajarish muddati</span>
                                <input className="input" type="date" value={proposalDeadline} onChange={(e) => setProposalDeadline(e.target.value)} required />
                            </label>
                            <label className="field">
                                <span>Taklif izohi</span>
                                <textarea className="textarea" maxLength={3000} rows={5} placeholder="Nima qilishingizni va qachon topshirishingizni yozing..." value={proposalMessage} onChange={(e) => setProposalMessage(e.target.value)} />
                            </label>
                            <div className="actions">
                                <button className="btn btn-secondary" type="button" onClick={() => setProposalModalJob(null)}>Bekor qilish</button>
                                <button className="btn btn-primary" type="submit" disabled={proposalSubmitting}>
                                    {proposalSubmitting ? "Saqlanmoqda..." : proposalModalExisting ? "Taklifni yangilash" : "Taklifni yuborish"}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        )}
        </AppLayout>
    )
}

function getAvatarSrc(url, apiBase) {
    if (!url) return ""
    return url.startsWith("http://") || url.startsWith("https://") ? url : apiBase + url
}

function getInitials(name) {
    const parts = String(name || "").trim().split(/\\s+/).filter(Boolean)
    return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?"
}

function getMessageDateKey(value) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ""
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

function formatMessageTime(value) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return "--:--"
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
}

function formatMessageDate(value) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return "Sana noma'lum"

    const today = new Date()
    const yesterday = new Date()
    yesterday.setDate(today.getDate() - 1)

    if (getMessageDateKey(date) === getMessageDateKey(today)) return "Bugun"
    if (getMessageDateKey(date) === getMessageDateKey(yesterday)) return "Kecha"

    return date.toLocaleDateString("uz-UZ", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    })
}

function DashboardChatAttachment({ url, name, type, apiBase, token, onOpen }) {
    const [src, setSrc] = useState("")
    const [error, setError] = useState(false)
    const [viewerOpen, setViewerOpen] = useState(false)
    const isImage = type === "image"

    useEffect(() => {
        if (!isImage) return undefined
        let objectUrl = ""
        let cancelled = false

        const load = async () => {
            try {
                const response = await fetch(apiBase + url, {
                    headers: { Authorization: `Bearer ${token}` }
                })
                if (!response.ok) throw new Error("Rasmni yuklab bo‘lmadi")
                const blob = await response.blob()
                if (cancelled) return
                objectUrl = URL.createObjectURL(blob)
                setSrc(objectUrl)
            } catch {
                if (!cancelled) setError(true)
            }
        }

        load()
        return () => {
            cancelled = true
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [apiBase, token, url, isImage])

    if (isImage && src && !error) {
        return (
            <>
                <button
                    type="button"
                    className="chat-image-thumb"
                    style={{ marginTop: 8 }}
                    onClick={() => setViewerOpen(true)}
                    aria-label={`Rasmni kattalashtirish: ${name}`}
                >
                    <img src={src} alt={name} />
                </button>
                {viewerOpen && (
                    <ImageViewer images={[src]} index={0} onClose={() => setViewerOpen(false)} onNavigate={() => {}} />
                )}
            </>
        )
    }

    if (isImage && !error && !src) {
        return <div className="notice" style={{ display: "inline-block", marginTop: 8 }}>Rasm yuklanmoqda...</div>
    }

    return (
        <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: 8 }}
            onClick={() => onOpen(url)}
        >
            {isImage ? `Rasmni ochish: ${name}` : `Fayl: ${name}`}
        </button>
    )
}
