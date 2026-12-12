import { useState, useEffect, useRef, useCallback } from "react"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { getLanguage, getLocale, t } from "../i18n/index.js"
import { formatMoney } from "../jobs/jobFormat"
import {
    DEPOSIT_ID_RE,
    depositStatusMessage,
    isOpenDeposit,
    isSafeCheckoutUrl,
    normalizeDepositResponse,
    pickResumableDeposit,
    trackDeposit,
    validateDepositAmount,
} from "../paymeDeposit"

function buildServiceTree(services) {
    const nodes = Object.fromEntries(services.map((service) => [
        String(service.id),
        { ...service, children: [] }
    ]))
    const roots = []

    services.forEach((service) => {
        const node = nodes[String(service.id)]
        if (service.parent_id == null) roots.push(node)
        else if (nodes[String(service.parent_id)]) nodes[String(service.parent_id)].children.push(node)
    })

    return roots
}

function ServiceNode({ node, level, selected, onSelect }) {
    const [open, setOpen] = useState(false)
    const hasChildren = node.children.length > 0

    return (
        <div>
            <div className="service-tree-row" style={{ paddingLeft: 10 + level * 20 }}>
                {hasChildren ? (
                    <button type="button" className="service-tree-toggle" onClick={() => setOpen(!open)}>
                        {open ? "▾" : "▸"}
                    </button>
                ) : <span className="service-tree-spacer" />}
                <button
                    type="button"
                    className={selected.includes(String(node.id)) ? "service-tree-item selected" : "service-tree-item"}
                    disabled={hasChildren}
                    onClick={() => onSelect(node)}
                >
                    {node.name}
                </button>
            </div>
            {open && hasChildren && node.children.map((child) => (
                <ServiceNode
                    key={child.id}
                    node={child}
                    level={level + 1}
                    selected={selected}
                    onSelect={onSelect}
                />
            ))}
        </div>
    )
}

export default function Profile() {
    const [form, setForm] = useState({
        first_name: "",
        last_name: "",
        birthday: "",
        username: "",
        email: "",
        bio: "",
        created_at: "",
        created_jobs_count: 0,
        completed_jobs_count: 0,
        avg_rating: 0,
        balance: 0,
        role: "user"
    })

    const [savedForm, setSavedForm] = useState(null)
    const [skills, setSkills] = useState([])
    const [savedSkills, setSavedSkills] = useState([])
    const [newSkill, setNewSkill] = useState("")
    const [services, setServices] = useState([])
    const [serviceSearch, setServiceSearch] = useState("")
    const [showServicePicker, setShowServicePicker] = useState(false)
    const [isEditing, setIsEditing] = useState(false)
    const [notice, setNoticeState] = useState({ text: "", ok: false })
    const [loading, setLoading] = useState(false)
    const [initialLoad, setInitialLoad] = useState(true)
    const [avatarUrl, setAvatarUrl] = useState("")
    const [avatarLoading, setAvatarLoading] = useState(false)
    const [cropImageUrl, setCropImageUrl] = useState("")
    const [cropZoom, setCropZoom] = useState(1)
    const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
    const [cropImageSize, setCropImageSize] = useState({ width: 500, height: 500 })
    const [cropDragging, setCropDragging] = useState(false)
    const [walletTransactions, setWalletTransactions] = useState([])
    const [portfolio, setPortfolio] = useState([])
    const [portfolioForm, setPortfolioForm] = useState({ title: "", description: "", url: "" })
    const [portfolioFile, setPortfolioFile] = useState(null)
    const [portfolioLoading, setPortfolioLoading] = useState(false)
    const portfolioFileRef = useRef(null)
    const [walletLoading, setWalletLoading] = useState(true)
    const [withdrawOpen, setWithdrawOpen] = useState(false)
    const [withdrawAmount, setWithdrawAmount] = useState("")
    const [withdrawLoading, setWithdrawLoading] = useState(false)
    const [depositOpen, setDepositOpen] = useState(false)
    const [depositAmount, setDepositAmount] = useState("")
    const [depositLoading, setDepositLoading] = useState(false)
    const [depositError, setDepositError] = useState("")
    const [depositConfig, setDepositConfig] = useState(null)
    const [depositTracking, setDepositTracking] = useState(null)
    const depositRunRef = useRef(0)
    // Read once, so React StrictMode's second effect run (dev) still sees the id after the URL is cleaned.
    const [returnDepositId] = useState(() => {
        const id = new URLSearchParams(window.location.search).get("payme_deposit") || ""
        return DEPOSIT_ID_RE.test(id) ? id : ""
    })
    const cropImageRef = useRef(null)
    const cropAreaRef = useRef(null)
    const cropDragRef = useRef({ x: 0, y: 0, startX: 0, startY: 0 })
    // ok = true shows the green success style; server errors and checks are warnings.
    const setNotice = (text, ok = false) => setNoticeState({ text, ok })

    const serviceTree = buildServiceTree(services)
    const filteredServices = services.filter((service) => service.name.toLowerCase().includes(serviceSearch.trim().toLowerCase()))
    const exactSearchServices = filteredServices.filter((service) => !services.some((item) => String(item.parent_id) === String(service.id)))

    useEffect(() => {
        const loadProfile = async () => {
            const token = localStorage.getItem("token")
            const result = await api("/profile", { token })

            if (result?.id) {
                const profile = {
                    first_name: result.first_name || "",
                    last_name: result.last_name || "",
                    birthday: result.birthday || "",
                    username: result.username || "",
                    email: result.email || "",
                    bio: result.bio || "",
                    created_at: result.created_at || "",
                    created_jobs_count: result.created_jobs_count || 0,
                    completed_jobs_count: result.completed_jobs_count || 0,
                    avg_rating: result.avg_rating || 0,
                    balance: Number(result.balance) || 0,
                    role: result.role || "user"
                }

                const profileSkills = Array.isArray(result.skills)
                    ? result.skills
                    : typeof result.skills === "string" && result.skills.trim()
                        ? result.skills.split(",").map((skill) => skill.trim()).filter(Boolean)
                        : []

                setForm(profile)
                setSavedForm(profile)
                setSkills(profileSkills)
                setSavedSkills(profileSkills)
                setAvatarUrl(result.avatar_url || "")
                setPortfolio(Array.isArray(result.portfolio) ? result.portfolio : [])
            }

            setInitialLoad(false)
        }

        loadProfile()
    }, [])

    useEffect(() => {
        const loadWallet = async () => {
            const token = localStorage.getItem("token") || ""
            const result = await api("/wallet", { token })
            if (result && typeof result === "object") {
                setForm((current) => ({ ...current, balance: Number(result.balance) || 0 }))
                setWalletTransactions(Array.isArray(result.transactions) ? result.transactions : [])
            }
            setWalletLoading(false)
        }
        loadWallet()
    }, [])

    useEffect(() => {
        const loadDepositConfig = async () => {
            const result = await api("/wallet/deposit-config", { token: localStorage.getItem("token") || "" })
            if (result?.ok) setDepositConfig(result)
        }
        loadDepositConfig()
    }, [])

    const refreshWallet = useCallback(async () => {
        const wallet = await api("/wallet", { token: localStorage.getItem("token") || "" })
        if (wallet?.ok) {
            setForm((current) => ({ ...current, balance: Number(wallet.balance) || 0 }))
            setWalletTransactions(Array.isArray(wallet.transactions) ? wallet.transactions : [])
        }
    }, [])

    // Follows one deposit using ONLY the backend's status (which itself asks Payme). The browser never decides
    // that a payment succeeded; the wallet is refreshed once the backend reports a final state.
    const followDeposit = useCallback(async (depositId, { resumed = false, maxAttempts = 40 } = {}) => {
        const run = ++depositRunRef.current
        const token = localStorage.getItem("token") || ""
        const reason = await trackDeposit({
            depositId,
            maxAttempts,
            fetchStatus: async (id) => normalizeDepositResponse(await api(`/wallet/deposits/${id}`, { token })),
            isCancelled: () => depositRunRef.current !== run,
            onUpdate: (update) => setDepositTracking({ ...update, deposit_id: depositId, resumed, polling: true }),
        })
        if (depositRunRef.current !== run) return
        setDepositTracking((current) => (current ? { ...current, polling: false } : current))
        if (reason === "final") await refreshWallet()
    }, [refreshWallet])

    // Returning from Payme (?payme_deposit=<id>, never trusted) or coming back later with an unfinished deposit.
    useEffect(() => {
        if (window.location.search.includes("payme_deposit")) {
            window.history.replaceState({}, "", window.location.pathname)
        }
        if (returnDepositId) {
            followDeposit(returnDepositId)
        } else {
            const runAtStart = depositRunRef.current
            api("/wallet/deposits", { token: localStorage.getItem("token") || "" }).then((list) => {
                const open = pickResumableDeposit(Array.isArray(list) ? list : [])
                if (open && depositRunRef.current === runAtStart) followDeposit(open.deposit_id, { resumed: true, maxAttempts: 1 })
            })
        }
        return () => { depositRunRef.current += 1 }
    }, [returnDepositId, followDeposit])
    useEffect(() => {
        const loadServices = async () => {
            const result = await api("/services", { token: localStorage.getItem("token") || "" })
            if (Array.isArray(result)) setServices(result)
        }
        loadServices()
    }, [])

    const formatWalletDate = (dateString) => {
        if (!dateString) return t("profile.wallet.unknownTime")
        const date = new Date(String(dateString).replace(" ", "T"))
        if (Number.isNaN(date.getTime())) return t("profile.wallet.unknownTime")
        return date.toLocaleString(getLocale(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    }

    const submitWithdrawal = async (event) => {
        event.preventDefault()
        const amount = Number(withdrawAmount)
        if (!Number.isFinite(amount) || amount <= 0) { setNotice(t("profile.wallet.invalidAmount")); return }
        if (amount > Number(form.balance || 0)) { setNotice(t("profile.wallet.notEnough")); return }
        setWithdrawLoading(true)
        const token = localStorage.getItem("token") || ""
        const result = await api("/wallet/withdraw", { method: "POST", body: { amount }, token })
        if (result?.msg === "ok") {
            setForm((current) => ({ ...current, balance: Number(result.balance) || 0 }))
            setWithdrawAmount("")
            setWithdrawOpen(false)
            setNotice(t("profile.wallet.withdrawn"), true)
            const wallet = await api("/wallet", { token })
            if (wallet && typeof wallet === "object") setWalletTransactions(Array.isArray(wallet.transactions) ? wallet.transactions : [])
        } else {
            setNotice(result?.msg || t("profile.wallet.withdrawFailed"))
        }
        setWithdrawLoading(false)
    }
    const submitDeposit = async (event) => {
        event.preventDefault()
        setDepositError("")
        const checked = validateDepositAmount(depositAmount, depositConfig)
        if (!checked.ok) { setDepositError(checked.error); return }
        setDepositLoading(true)
        const token = localStorage.getItem("token") || ""
        const result = await api("/wallet/deposits", { method: "POST", body: { amount: checked.amount, provider: "payme" }, token })
        if (result?.ok && isSafeCheckoutUrl(result.checkout_url)) {
            window.location.assign(result.checkout_url)
            return
        }
        if (result?.status === 503) setDepositConfig((current) => ({ ...(current || {}), enabled: false }))
        setDepositError(result?.ok ? t("profile.wallet.paymeOpenFailed") : (result?.msg || t("profile.wallet.topUpFailed")))
        setDepositLoading(false)
    }
    const depositMessage = depositStatusMessage(depositTracking)
    const startEditing = () => {
        setSavedForm({ ...form })
        setSavedSkills([...skills])
        setServiceSearch("")
        setShowServicePicker(false)
        setNotice("")
        setIsEditing(true)
    }

    const cancelEditing = () => {
        if (savedForm) setForm({ ...savedForm })
        setSkills([...savedSkills])
        setNewSkill("")
        setServiceSearch("")
        setShowServicePicker(false)
        setNotice("")
        setIsEditing(false)
    }

    const submit = async (e) => {
        e.preventDefault()
        setNotice("")
        setLoading(true)

        const token = localStorage.getItem("token")
        const result = await api("/profile", {
            method: "PUT",
            token,
            body: {
                ...form,
                skills: skills.join(", ")
            }
        })

        setLoading(false)

        if (result?.msg === "ok") {
            const updatedUser = {
                ...(JSON.parse(localStorage.getItem("user") || "null") || {}),
                ...form,
                skills: skills.join(", ")
            }
            localStorage.setItem("user", JSON.stringify(updatedUser))

            setSavedForm({ ...form })
            setSavedSkills([...skills])
            setServiceSearch("")
            setShowServicePicker(false)
            setNotice(t("profile.saved"), true)
            setIsEditing(false)
            setTimeout(() => setNotice(""), 3000)
        } else {
            setNotice(result?.msg || t("profile.saveFailed"))
        }
    }

    const addServiceSkill = (service) => {
        if (!skills.some((item) => item.toLowerCase() === service.name.toLowerCase())) {
            setSkills([...skills, service.name])
        }
        setServiceSearch("")
        setShowServicePicker(false)
    }

    const closeCropModal = () => {
        if (cropImageUrl) URL.revokeObjectURL(cropImageUrl)
        setCropImageUrl("")
        setCropZoom(1)
        setCropOffset({ x: 0, y: 0 })
        setCropImageSize({ width: 500, height: 500 })
        setCropDragging(false)
    }

    const selectAvatar = (event) => {
        const file = event.target.files?.[0]
        event.target.value = ""
        if (!file) return

        const allowedTypes = ["image/png", "image/jpeg", "image/webp"]
        if (!allowedTypes.includes(file.type)) {
            setNotice(t("profile.avatar.wrongType"))
            return
        }

        if (file.size > 5 * 1024 * 1024) {
            setNotice(t("profile.avatar.tooBig"))
            return
        }

        if (cropImageUrl) URL.revokeObjectURL(cropImageUrl)
        setCropImageUrl(URL.createObjectURL(file))
        setCropZoom(1)
        setCropOffset({ x: 0, y: 0 })
        setCropImageSize({ width: 500, height: 500 })
        setCropDragging(false)
        setNotice("")
    }

    const handleCropPointerDown = (event) => {
        event.preventDefault()
        const pointX = event.clientX
        const pointY = event.clientY
        cropDragRef.current = {
            x: cropOffset.x,
            y: cropOffset.y,
            startX: pointX,
            startY: pointY
        }
        setCropDragging(true)
        event.currentTarget.setPointerCapture?.(event.pointerId)
    }

    const handleCropPointerMove = (event) => {
        if (!cropDragging) return

        const area = cropAreaRef.current
        const image = cropImageRef.current
        if (!area || !image) return

        const zoomedWidth = image.offsetWidth * cropZoom
        const zoomedHeight = image.offsetHeight * cropZoom
        const maxX = Math.max(0, (zoomedWidth - area.clientWidth) / 2)
        const maxY = Math.max(0, (zoomedHeight - area.clientHeight) / 2)

        const nextX = cropDragRef.current.x + event.clientX - cropDragRef.current.startX
        const nextY = cropDragRef.current.y + event.clientY - cropDragRef.current.startY

        setCropOffset({
            x: Math.max(-maxX, Math.min(maxX, nextX)),
            y: Math.max(-maxY, Math.min(maxY, nextY))
        })
    }

    const handleCropPointerUp = (event) => {
        setCropDragging(false)
        event.currentTarget.releasePointerCapture?.(event.pointerId)
    }

    const handleCropZoomChange = (event) => {
        const nextZoom = Number(event.target.value)
        const previousZoom = cropZoom
        if (previousZoom <= 0) {
            setCropZoom(nextZoom)
            return
        }

        const ratio = nextZoom / previousZoom
        const area = cropAreaRef.current
        const image = cropImageRef.current
        if (!area || !image) {
            setCropZoom(nextZoom)
            return
        }

        const zoomedWidth = image.offsetWidth * nextZoom
        const zoomedHeight = image.offsetHeight * nextZoom
        const maxX = Math.max(0, (zoomedWidth - area.clientWidth) / 2)
        const maxY = Math.max(0, (zoomedHeight - area.clientHeight) / 2)

        setCropZoom(nextZoom)
        setCropOffset({
            x: Math.max(-maxX, Math.min(maxX, cropOffset.x * ratio)),
            y: Math.max(-maxY, Math.min(maxY, cropOffset.y * ratio))
        })
    }

    const resetCrop = () => {
        setCropZoom(1)
        setCropOffset({ x: 0, y: 0 })
    }

    const saveCroppedAvatar = async () => {
        const area = cropAreaRef.current
        const image = cropImageRef.current
        if (!area || !image || !cropImageUrl) return

        setAvatarLoading(true)
        setNotice("")

        try {
            const areaSize = area.clientWidth
            const naturalWidth = image.naturalWidth
            const naturalHeight = image.naturalHeight
            if (!areaSize || !naturalWidth || !naturalHeight) {
                setNotice(t("profile.avatar.prepareFailed"))
                return
            }

            const baseScale = Math.max(areaSize / naturalWidth, areaSize / naturalHeight)
            const scale = baseScale * cropZoom
            const displayedWidth = naturalWidth * scale
            const displayedHeight = naturalHeight * scale
            const centerX = areaSize / 2 + cropOffset.x
            const centerY = areaSize / 2 + cropOffset.y
            const left = centerX - displayedWidth / 2
            const top = centerY - displayedHeight / 2

            const sourceX = Math.max(0, -left / scale)
            const sourceY = Math.max(0, -top / scale)
            const sourceSize = Math.min(
                naturalWidth - sourceX,
                naturalHeight - sourceY,
                areaSize / scale
            )

            if (sourceSize <= 0) {
                setNotice(t("profile.avatar.cropFailed"))
                return
            }

            const canvas = document.createElement("canvas")
            canvas.width = 512
            canvas.height = 512
            const context = canvas.getContext("2d")

            if (!context) {
                setNotice(t("profile.avatar.prepareFailed"))
                return
            }

            context.imageSmoothingEnabled = true
            context.imageSmoothingQuality = "high"
            context.drawImage(
                image,
                sourceX,
                sourceY,
                sourceSize,
                sourceSize,
                0,
                0,
                canvas.width,
                canvas.height
            )

            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92))
            if (!blob) {
                setNotice(t("profile.avatar.prepareFailed"))
                return
            }

            const data = new FormData()
            data.append("image", new File([blob], "avatar.jpg", { type: "image/jpeg" }))

            const token = localStorage.getItem("token") || ""
            const response = await fetch((import.meta.env.VITE_API_URL || "http://localhost:5000") + "/profile/avatar", {
                method: "POST",
                headers: { "X-Lang": getLanguage(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: data
            })

            const result = await response.json().catch(() => ({}))
            if (!response.ok) {
                setNotice(result?.msg || t("profile.avatar.uploadFailed"))
                return
            }

            const nextAvatarUrl = result.avatar_url || ""
            setAvatarUrl(nextAvatarUrl)

            const currentUser = JSON.parse(localStorage.getItem("user") || "null")
            if (currentUser) {
                localStorage.setItem("user", JSON.stringify({
                    ...currentUser,
                    avatar_url: nextAvatarUrl
                }))
            }

            closeCropModal()
            setNotice(t("profile.avatar.saved"), true)
            setTimeout(() => setNotice(""), 3000)
        } catch {
            setNotice(t("profile.avatar.uploadFailed"))
        } finally {
            setAvatarLoading(false)
        }
    }

    const addSkill = () => {
        const skill = newSkill.trim()
        if (skill && !skills.some((item) => item.toLowerCase() === skill.toLowerCase())) {
            setSkills([...skills, skill])
            setNewSkill("")
        }
    }

    const removeSkill = (indexToRemove) => {
        setSkills(skills.filter((_, index) => index !== indexToRemove))
    }

    // "3 oy" for the stat card; with ago = true "3 oy oldin" for the "joined" row.
    const getMembershipDuration = (dateString, ago = false) => {
        if (!dateString) return ago ? t("profile.membership.recently") : t("profile.membership.new")

        const createdDate = new Date(dateString)
        if (Number.isNaN(createdDate.getTime())) return ago ? t("profile.membership.recently") : t("profile.membership.new")

        const diffDays = Math.max(1, Math.ceil(Math.abs(new Date() - createdDate) / (1000 * 60 * 60 * 24)))

        if (diffDays < 30) return ago ? t("profile.membership.daysAgo", { count: diffDays }) : t("profile.membership.days", { count: diffDays })
        const diffMonths = Math.floor(diffDays / 30)
        if (diffMonths < 12) return ago ? t("profile.membership.monthsAgo", { count: diffMonths }) : t("profile.membership.months", { count: diffMonths })
        const diffYears = Number((diffDays / 365).toFixed(1))
        const years = getLanguage() === "uz"
            ? diffYears.toFixed(1)
            : diffYears.toLocaleString(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
        return ago ? t("profile.membership.yearsAgo", { count: diffYears, years }) : t("profile.membership.years", { count: diffYears, years })
    }

    const fullName = `${form.first_name} ${form.last_name}`.trim() || form.username || t("profile.userFallback")
    const initials = fullName
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "U"

    return (
        <>
        <AppLayout
            title={t("profile.title")}
            subtitle={t("profile.subtitle")}
        >
            {initialLoad ? (
                <div className="empty-state">{t("profile.loading")}</div>
            ) : (
                <div className="profile-page">
                    {notice.text && (
                        <div className={notice.ok ? "notice ok" : "notice warn"}>
                            {notice.text}
                        </div>
                    )}

                    <section className="profile-hero card">
                        <div className="profile-identity">
                            <label className="profile-avatar-wrap" title={t("profile.avatar.change")}>
                                <div className="profile-avatar">
                                    {avatarUrl ? <img src={(import.meta.env.VITE_API_URL || "http://localhost:5000") + avatarUrl} alt={t("profile.avatar.alt")} /> : initials}
                                    {isEditing && (
                                        <span className="profile-avatar-edit" aria-label={t("profile.avatar.upload")}>
                                            {avatarLoading ? "..." : "✎"}
                                        </span>
                                    )}
                                </div>
                                {isEditing && (
                                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectAvatar} disabled={avatarLoading} />
                                )}
                            </label>
                            <div className="profile-identity-text">
                                <div className="profile-name-row">
                                    <h2>{fullName}</h2>
                                    <span className="profile-role">{form.role === "admin" ? t("profile.role.admin") : t("profile.role.user")}</span>
                                </div>
                                <p>@{form.username || t("profile.usernameFallback")}</p>
                                <span>{form.email || t("profile.noEmail")}</span>
                            </div>
                        </div>

                        <div className="profile-hero-actions">
                            {!isEditing && (
                                <button className="btn btn-primary" onClick={startEditing}>
                                    {t("profile.edit")}
                                </button>
                            )}
                        </div>
                    </section>

                    <section className="profile-stat-grid">
                        <div className="profile-stat card">
                            <span className="profile-stat-icon">01</span>
                            <div>
                                <div className="stat-label">{t("profile.stats.posted")}</div>
                                <div className="stat-value">{form.created_jobs_count}</div>
                            </div>
                        </div>
                        <div className="profile-stat card">
                            <span className="profile-stat-icon">02</span>
                            <div>
                                <div className="stat-label">{t("profile.stats.completed")}</div>
                                <div className="stat-value">{form.completed_jobs_count}</div>
                            </div>
                        </div>
                        <div className="profile-stat card">
                            <span className="profile-stat-icon">03</span>
                            <div>
                                <div className="stat-label">{t("profile.stats.rating")}</div>
                                <div className="stat-value">{Number(form.avg_rating).toFixed(1)} <small>★</small></div>
                            </div>
                        </div>
                        <div className="profile-stat card">
                            <span className="profile-stat-icon">04</span>
                            <div>
                                <div className="stat-label">{t("profile.stats.onFinJob")}</div>
                                <div className="stat-value profile-stat-small">{getMembershipDuration(form.created_at)}</div>
                            </div>
                        </div>
                    </section>

                    <section className="profile-wallet-card">
                        <div className="profile-wallet-top">
                            <div>
                                <span className="profile-wallet-eyebrow">{t("profile.wallet.eyebrow")}</span>
                                <h3>{t("profile.wallet.title")}</h3>
                                <p>{t("profile.wallet.text")}</p>
                            </div>
                            <div className="profile-wallet-balance">
                                <span>{t("profile.wallet.balance")}</span>
                                <strong>{Number(form.balance).toLocaleString(getLocale())}</strong>
                                <small>{t("profile.wallet.currency")}</small>
                            </div>
                        </div>
                        {depositMessage && (
                            <div className={`profile-deposit-status ${depositMessage.tone}`} role="status" aria-live="polite">
                                <span>{depositMessage.text}</span>
                                {depositTracking.deposit_id && !depositTracking.polling && (isOpenDeposit(depositTracking) || depositTracking.status === "error") && (
                                    <div className="profile-deposit-actions">
                                        {isOpenDeposit(depositTracking) && isSafeCheckoutUrl(depositTracking.checkout_url) && (
                                            <button type="button" className="btn btn-secondary" onClick={() => window.location.assign(depositTracking.checkout_url)}>{t("profile.wallet.continuePayment")}</button>
                                        )}
                                        <button type="button" className="btn btn-secondary" onClick={() => followDeposit(depositTracking.deposit_id)}>{t("profile.wallet.refreshStatus")}</button>
                                    </div>
                                )}
                            </div>
                        )}
                        <div className="profile-wallet-controls">
                            {depositConfig?.enabled && (
                                <button type="button" className="profile-wallet-deposit-btn" onClick={() => { setDepositOpen((current) => !current); setDepositError("") }}>
                                    {depositOpen ? t("profile.close") : t("profile.wallet.topUp")}
                                </button>
                            )}
                            {depositConfig && !depositConfig.enabled && (
                                <span className="profile-deposit-disabled">{t("profile.wallet.topUpUnavailable")}</span>
                            )}
                            <button type="button" className="profile-wallet-withdraw-btn" onClick={() => setWithdrawOpen((current) => !current)} disabled={walletLoading || Number(form.balance) <= 0}>
                                {withdrawOpen ? t("profile.close") : t("profile.wallet.withdraw")}
                            </button>
                            <span>{t("profile.wallet.testNote")}</span>
                        </div>
                        {depositOpen && depositConfig?.enabled && (
                            <form className="profile-withdraw-box profile-deposit-box" onSubmit={submitDeposit}>
                                <div className="profile-withdraw-field">
                                    <label htmlFor="deposit-amount">{t("profile.wallet.topUpAmount")}</label>
                                    <div className="profile-withdraw-row">
                                        <input id="deposit-amount" className="input" type="text" inputMode="numeric" autoComplete="off" placeholder={t("profile.wallet.amountPlaceholder")} value={depositAmount} onChange={(e) => setDepositAmount(e.target.value.replace(/[^\d]/g, ""))} />
                                    </div>
                                    <div className="profile-deposit-chips">
                                        {[50000, 100000, 500000, 1000000].map((value) => (
                                            <button type="button" key={value} className="btn btn-secondary" onClick={() => setDepositAmount(String(value))}>{value.toLocaleString(getLocale())}</button>
                                        ))}
                                    </div>
                                    <div className="profile-deposit-method">
                                        <label><input type="radio" name="deposit-method" value="payme" checked readOnly /> Payme</label>
                                        <small>{t("profile.wallet.paymeNote")}</small>
                                    </div>
                                    {depositConfig?.test_mode && <small className="profile-deposit-test">{t("profile.wallet.testMode")}</small>}
                                    {depositError && <small className="profile-deposit-error" role="alert">{depositError}</small>}
                                </div>
                                <button type="submit" className="btn btn-success" disabled={depositLoading || !depositAmount}>
                                    {depositLoading ? t("profile.wallet.openingPayme") : t("profile.wallet.topUp")}
                                </button>
                            </form>
                        )}
                        {withdrawOpen && (
                            <form className="profile-withdraw-box" onSubmit={submitWithdrawal}>
                                <div className="profile-withdraw-field">
                                    <label>{t("profile.wallet.withdrawAmount")}</label>
                                    <div className="profile-withdraw-row">
                                        <input className="input" type="number" min="1" max={Number(form.balance || 0)} step="0.01" placeholder={t("profile.wallet.amountPlaceholder")} value={withdrawAmount} onChange={(e) => setWithdrawAmount(e.target.value)} />
                                        <button type="button" className="btn btn-secondary" onClick={() => setWithdrawAmount(String(Number(form.balance || 0)))}>{t("profile.wallet.withdrawAll")}</button>
                                    </div>
                                </div>
                                <button type="submit" className="btn btn-success" disabled={withdrawLoading || !withdrawAmount}>
                                    {withdrawLoading ? t("profile.wallet.withdrawing") : t("profile.wallet.confirm")}
                                </button>
                            </form>
                        )}
                        <div className="profile-wallet-history">
                            <div className="profile-wallet-history-head">
                                <div>
                                    <span className="profile-wallet-eyebrow">{t("profile.wallet.historyEyebrow")}</span>
                                    <h4>{t("profile.wallet.historyTitle")}</h4>
                                </div>
                                <span>{t("profile.wallet.historyCount", { count: walletTransactions.length })}</span>
                            </div>
                            {walletLoading ? (
                                <div className="profile-wallet-empty">{t("profile.wallet.historyLoading")}</div>
                            ) : walletTransactions.length ? (
                                <div className="profile-wallet-transactions">
                                    {walletTransactions.slice(0, 8).map((transaction, index) => {
                                        const amount = Number(transaction.amount || 0)
                                        const income = amount > 0
                                        return (
                                            <div className="profile-wallet-transaction" key={transaction.created_at + "-" + index}>
                                                <div className={income ? "profile-wallet-transaction-icon income" : "profile-wallet-transaction-icon outcome"}>{income ? "+" : "−"}</div>
                                                <div className="profile-wallet-transaction-text">
                                                    <strong>{transaction.description}</strong>
                                                    <span>{formatWalletDate(transaction.created_at)}</span>
                                                </div>
                                                <div className={income ? "profile-wallet-transaction-amount income" : "profile-wallet-transaction-amount outcome"}>
                                                    {income ? "+" : "−"}{formatMoney(Math.abs(amount))}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            ) : (
                                <div className="profile-wallet-empty">{t("profile.wallet.historyEmpty")}</div>
                            )}
                        </div>
                    </section>
                    <div className="profile-content-grid">
                        <section className="card">
                            <div className="profile-section-head">
                                <div>
                                    <span className="profile-eyebrow">{t("profile.info.eyebrow")}</span>
                                    <h3 className="section-title">{t("profile.info.title")}</h3>
                                </div>
                                {!isEditing && <span className="profile-status">{t("profile.viewOnly")}</span>}
                            </div>

                            <form className="form" onSubmit={submit}>
                                <div className="form-row">
                                    <div>
                                        <label className="helper profile-label">{t("profile.info.firstName")}</label>
                                        <input
                                            className="input"
                                            value={form.first_name}
                                            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                                            disabled={!isEditing}
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="helper profile-label">{t("profile.info.lastName")}</label>
                                        <input
                                            className="input"
                                            value={form.last_name}
                                            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                                            disabled={!isEditing}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="form-row">
                                    <div>
                                        <label className="helper profile-label">{t("profile.info.birthday")}</label>
                                        <input
                                            className="input"
                                            type="date"
                                            value={form.birthday}
                                            onChange={(e) => setForm({ ...form, birthday: e.target.value })}
                                            disabled={!isEditing}
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="helper profile-label">{t("profile.info.username")}</label>
                                        <input
                                            className="input"
                                            value={form.username}
                                            onChange={(e) => setForm({ ...form, username: e.target.value })}
                                            disabled={!isEditing}
                                            required
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="helper profile-label">{t("profile.info.email")}</label>
                                    <input
                                        className="input"
                                        type="email"
                                        value={form.email}
                                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                                        disabled={!isEditing}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="helper profile-label">{t("profile.info.about")}</label>
                                    <textarea
                                        className="textarea"
                                        value={form.bio}
                                        onChange={(e) => setForm({ ...form, bio: e.target.value })}
                                        disabled={!isEditing}
                                        placeholder={t("profile.info.aboutPlaceholder")}
                                    />
                                </div>

                                {isEditing && (
                                    <div className="profile-form-actions">
                                        <button type="submit" className="btn btn-primary" disabled={loading}>
                                            {loading ? t("profile.saving") : t("profile.saveChanges")}
                                        </button>
                                        <button type="button" className="btn btn-secondary" onClick={cancelEditing}>
                                            {t("profile.cancel")}
                                        </button>
                                    </div>
                                )}
                            </form>
                        </section>

                        <div className="profile-side">
                            <section className="card">
                                <div className="profile-section-head">
                                    <div>
                                        <span className="profile-eyebrow">{t("profile.skills.eyebrow")}</span>
                                        <h3 className="section-title">{t("profile.skills.title")}</h3>
                                    </div>
                                    <span className="profile-count">{skills.length}</span>
                                </div>

                                {skills.length > 0 ? (
                                    <div className="profile-skills">
                                        {skills.map((skill, index) => (
                                            <span key={index} className="profile-skill">
                                                {skill}
                                                {isEditing && (
                                                    <button type="button" onClick={() => removeSkill(index)} aria-label={t("profile.skills.remove", { skill })}>
                                                        ×
                                                    </button>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="profile-empty">
                                        <strong>{t("profile.skills.empty")}</strong>
                                        <span>{t("profile.skills.emptyHint")}</span>
                                    </div>
                                )}

                                {isEditing && (
                                    <div className="profile-skill-add">
                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={() => {
                                                setShowServicePicker((current) => !current)
                                                setServiceSearch("")
                                            }}
                                        >
                                            {showServicePicker ? t("profile.close") : t("profile.skills.add")}
                                        </button>

                                        {showServicePicker && (
                                            <div className="profile-service-picker">
                                                <div className="service-search">
                                                    <input
                                                        autoFocus
                                                        className="input"
                                                        type="search"
                                                        placeholder={t("profile.skills.search")}
                                                        value={serviceSearch}
                                                        onChange={(e) => setServiceSearch(e.target.value)}
                                                    />
                                                </div>

                                                <div className="service-tree">
                                                    {serviceSearch.trim() ? (
                                                        exactSearchServices.length ? exactSearchServices.map((service) => (
                                                            <button
                                                                key={service.id}
                                                                type="button"
                                                                className={skills.some((item) => item.toLowerCase() === service.name.toLowerCase()) ? "service-search-result selected" : "service-search-result"}
                                                                onClick={() => addServiceSkill(service)}
                                                            >
                                                                {service.name}
                                                            </button>
                                                        )) : (
                                                            <div className="empty-state">{t("profile.skills.notFound")}</div>
                                                        )
                                                    ) : (
                                                        serviceTree.map((node) => (
                                                            <ServiceNode
                                                                key={node.id}
                                                                node={node}
                                                                level={0}
                                                                selected={[]}
                                                                onSelect={addServiceSkill}
                                                            />
                                                        ))
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        <input
                                            className="input"
                                            type="text"
                                            placeholder={t("profile.skills.other")}
                                            value={newSkill}
                                            onChange={(e) => setNewSkill(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault()
                                                    addSkill()
                                                }
                                            }}
                                        />
                                    </div>
                                )}
                            </section>

                            <section className="card profile-info-card">
                                <span className="profile-eyebrow">{t("profile.account.eyebrow")}</span>
                                <div className="profile-info-row">
                                    <span>{t("profile.account.status")}</span>
                                    <strong><i className="profile-online-dot" /> {t("profile.account.active")}</strong>
                                </div>
                                <div className="profile-info-row">
                                    <span>{t("profile.account.joined")}</span>
                                    <strong>{getMembershipDuration(form.created_at, true)}</strong>
                                </div>
                                <div className="profile-info-row">
                                    <span>{t("profile.account.type")}</span>
                                    <strong>{form.role === "admin" ? t("profile.account.admin") : t("profile.account.standard")}</strong>
                                </div>
                            </section>
                        </div>
                    </div>

                <section className="card" style={{ marginTop: 18 }}>
                    <div className="profile-section-head">
                        <div>
                            <span className="profile-eyebrow">{t("profile.portfolio.eyebrow")}</span>
                            <h3 className="section-title">{t("profile.portfolio.title")}</h3>
                            <p className="muted">{t("profile.portfolio.hint")}</p>
                        </div>
                        <span className="profile-count">{portfolio.length}/3</span>
                    </div>

                    {portfolio.length > 0 ? (
                        <div style={{ display: "grid", gap: 10 }}>
                            {portfolio.map((item) => (
                                <article key={item.id} className="card" style={{ margin: 0 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                                        <div style={{ minWidth: 0 }}>
                                            <strong>{item.title}</strong>
                                            {item.description && <p style={{ margin: "6px 0 0" }}>{item.description}</p>}
                                            {item.image_url && (
                                                <img
                                                    src={(import.meta.env.VITE_API_URL || "http://localhost:5000") + item.image_url}
                                                    alt={item.title}
                                                    style={{ display: "block", width: "100%", maxWidth: 420, maxHeight: 240, objectFit: "cover", borderRadius: 14, marginTop: 10 }}
                                                />
                                            )}
                                            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
                                                {item.url && (
                                                    <a href={item.url} target="_blank" rel="noreferrer">
                                                        {t("profile.portfolio.viewProject")} →
                                                    </a>
                                                )}
                                                {item.file_url && (
                                                    <a href={(import.meta.env.VITE_API_URL || "http://localhost:5000") + item.file_url} target="_blank" rel="noreferrer">
                                                        {item.file_name || t("profile.portfolio.openFile")} →
                                                    </a>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={async () => {
                                                const result = await api(`/portfolio/${item.id}`, { method: "DELETE", token: localStorage.getItem("token") || "" })
                                                if (result?.ok) {
                                                    setPortfolio((items) => items.filter((current) => current.id !== item.id))
                                                    setNotice(t("profile.portfolio.deleted"), true)
                                                } else {
                                                    setNotice(result?.msg || t("profile.portfolio.deleteFailed"))
                                                }
                                            }}
                                        >
                                            {t("profile.portfolio.delete")}
                                        </button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    ) : (
                        <div className="profile-empty" style={{ marginBottom: 14 }}>
                            <strong>{t("profile.portfolio.empty")}</strong>
                            <span>{t("profile.portfolio.emptyHint")}</span>
                        </div>
                    )}

                    {portfolio.length >= 3 && (
                        <div className="notice" style={{ marginTop: 12 }}>
                            {t("profile.portfolio.limit")}
                        </div>
                    )}

                    <form
                        className="form"
                        style={{ marginTop: 16 }}
                        onSubmit={async (event) => {
                            event.preventDefault()
                            if (portfolio.length >= 3) {
                                setNotice(t("profile.portfolio.limit"))
                                return
                            }
                            if (!portfolioFile && !portfolioForm.title.trim()) {
                                setNotice(t("profile.portfolio.needTitle"))
                                return
                            }
                            if (portfolioFile && portfolioFile.size > 10 * 1024 * 1024) {
                                setNotice(t("profile.portfolio.fileTooBig"))
                                return
                            }

                            setPortfolioLoading(true)
                            const token = localStorage.getItem("token") || ""
                            let result

                            if (portfolioFile) {
                                const data = new FormData()
                                const title = portfolioForm.title.trim() || portfolioFile.name.replace(/\.[^/.]+$/, "")
                                data.append("title", title)
                                data.append("description", portfolioForm.description)
                                data.append("url", portfolioForm.url)
                                data.append("file", portfolioFile)
                                result = await api("/portfolio/upload", {
                                    method: "POST",
                                    token,
                                    body: data
                                })
                            } else {
                                result = await api("/portfolio", {
                                    method: "POST",
                                    token,
                                    body: portfolioForm
                                })
                            }

                            setPortfolioLoading(false)
                            if (result?.ok) {
                                const refreshed = await api("/portfolio", { token })
                                setPortfolio(Array.isArray(refreshed) ? refreshed : portfolio)
                                setPortfolioForm({ title: "", description: "", url: "" })
                                setPortfolioFile(null)
                                if (portfolioFileRef.current) portfolioFileRef.current.value = ""
                                setNotice(t("profile.portfolio.added"), true)
                            } else {
                                setNotice(result?.msg || t("profile.portfolio.addFailed"))
                            }
                        }}
                    >
                        <div className="form-row">
                            <label>
                                <span className="helper profile-label">{t("profile.portfolio.name")}</span>
                                <input className="input" maxLength={120} value={portfolioForm.title} onChange={(e) => setPortfolioForm({ ...portfolioForm, title: e.target.value })} placeholder={t("profile.portfolio.namePlaceholder")} />
                            </label>
                            <label>
                                <span className="helper profile-label">{t("profile.portfolio.link")}</span>
                                <input className="input" type="url" value={portfolioForm.url} onChange={(e) => setPortfolioForm({ ...portfolioForm, url: e.target.value })} placeholder="https://..." />
                            </label>
                        </div>
                        <label>
                            <span className="helper profile-label">{t("profile.portfolio.description")}</span>
                            <textarea className="textarea" maxLength={2000} value={portfolioForm.description} onChange={(e) => setPortfolioForm({ ...portfolioForm, description: e.target.value })} placeholder={t("profile.portfolio.descriptionPlaceholder")} />
                        </label>
                        <label>
                            <span className="helper profile-label">{t("profile.portfolio.file")}</span>
                            <input
                                ref={portfolioFileRef}
                                className="input"
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,application/pdf,image/png,image/jpeg,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                onChange={(event) => {
                                    const file = event.target.files?.[0] || null
                                    if (!file) {
                                        setPortfolioFile(null)
                                        return
                                    }
                                    if (file.size > 10 * 1024 * 1024) {
                                        event.target.value = ""
                                        setPortfolioFile(null)
                                        setNotice(t("profile.portfolio.fileTooBig"))
                                        return
                                    }
                                    setPortfolioFile(file)
                                    setNotice("")
                                }}
                            />
                            <span className="helper">{t("profile.portfolio.fileHint")}</span>
                        </label>
                        <button className="btn btn-primary" type="submit" disabled={portfolioLoading}>
                            {portfolioLoading ? t("profile.saving") : t("profile.portfolio.add")}
                        </button>
                    </form>
                </section>
                </div>
            )}
        </AppLayout>
        {cropImageUrl && (
                <div className="avatar-crop-backdrop" role="dialog" aria-modal="true" aria-label={t("profile.crop.dialog")}>
                    <div className="avatar-crop-modal">
                        <div className="avatar-crop-head">
                            <div>
                                <span className="profile-eyebrow">{t("profile.crop.eyebrow")}</span>
                                <h3 className="section-title">{t("profile.crop.title")}</h3>
                                <p>{t("profile.crop.hint")}</p>
                            </div>
                            <button type="button" className="avatar-crop-close" onClick={closeCropModal} disabled={avatarLoading}>×</button>
                        </div>

                        <div
                            ref={cropAreaRef}
                            className={cropDragging ? "avatar-crop-area dragging" : "avatar-crop-area"}
                            onPointerDown={handleCropPointerDown}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                        >
                            <img
                                ref={cropImageRef}
                                src={cropImageUrl}
                                alt={t("profile.crop.previewAlt")}
                                draggable="false"
                                style={{width: `${cropImageSize.width}px`, height: `${cropImageSize.height}px`, transform: `translate(calc(-50% + ${cropOffset.x}px), calc(-50% + ${cropOffset.y}px)) scale(${cropZoom})`}}
                                onLoad={(event) => {
                                    const areaWidth = cropAreaRef.current?.clientWidth || 500
                                    const naturalWidth = event.currentTarget.naturalWidth
                                    const naturalHeight = event.currentTarget.naturalHeight
                                    const scale = Math.max(areaWidth / naturalWidth, areaWidth / naturalHeight)
                                    setCropImageSize({
                                        width: naturalWidth * scale,
                                        height: naturalHeight * scale
                                    })
                                    setCropOffset({ x: 0, y: 0 })
                                }}
                            />
                            <div className="avatar-crop-circle" />
                        </div>

                        <div className="avatar-crop-controls">
                            <div className="avatar-crop-zoom-row">
                                <span className="avatar-crop-zoom-label">{t("profile.crop.zoom")}</span>
                                <input
                                    type="range"
                                    min="1"
                                    max="3"
                                    step="0.01"
                                    value={cropZoom}
                                    onChange={handleCropZoomChange}
                                    disabled={avatarLoading}
                                />
                                <strong>{Math.round(cropZoom * 100)}%</strong>
                            </div>
                            <button type="button" className="btn btn-secondary avatar-crop-reset" onClick={resetCrop} disabled={avatarLoading}>
                                {t("profile.crop.reset")}
                            </button>
                        </div>

                        <div className="avatar-crop-actions">
                            <button type="button" className="btn btn-secondary" onClick={closeCropModal} disabled={avatarLoading}>
                                {t("profile.cancel")}
                            </button>
                            <button type="button" className="btn btn-primary" onClick={saveCroppedAvatar} disabled={avatarLoading}>
                                {avatarLoading ? t("profile.saving") : t("profile.crop.save")}
                            </button>
                        </div>
                    </div>
                </div>
        )}

        </>
    )
}
