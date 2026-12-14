import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import { maxDeadlineIso, toIsoDate, todayIso } from "../deadline"
import JobCard from "../jobs/JobCard"
import LocationInput from "../components/LocationInput"
import { resolveLocationCoordinates } from "../components/locationResolver"
import { formatDate, formatMoney, jobFormChecklist } from "../jobs/jobFormat"
import { getLanguage, getLocale, t } from "../i18n/index.js"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")

const MAX_JOB_IMAGES = 5
const MAX_JOB_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_TOTAL_UPLOAD_BYTES = 9.5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
const TITLE_MAX = 160
const DESCRIPTION_MAX = 5000
const DRAFT_KEY = "finjob-job-draft"
const EMPTY_FORM = { title: "", description: "", price: "", currency: "UZS", location: "", location_latitude: null, location_longitude: null, deadline: "" }
// Texts are built on each render (not at import time) so they follow the chosen language.
const deadlineShortcuts = () => [
    { label: t("create.deadline.days3"), days: 3 },
    { label: t("create.deadline.week1"), days: 7 },
    { label: t("create.deadline.weeks2"), days: 14 },
    { label: t("create.deadline.month1"), days: 30 }
]
const tips = () => [
    [t("create.tips.title.title"), t("create.tips.title.text")],
    [t("create.tips.details.title"), t("create.tips.details.text")],
    [t("create.tips.price.title"), t("create.tips.price.text")],
    [t("create.tips.location.title"), t("create.tips.location.text")],
    [t("create.tips.photos.title"), t("create.tips.photos.text")]
]

// Uzbek keeps plain numbers; Russian and English use their own digit grouping.
function formatNumber(value) {
    return getLanguage() === "uz" ? String(value) : value.toLocaleString(getLocale())
}

// Downscale large photos in the browser so several phone pictures fit in one request.
async function shrinkImage(file, maxDimension = 1920) {
    try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
        if (scale === 1 && file.size <= 1024 * 1024) {
            bitmap.close?.()
            return file
        }
        const canvas = document.createElement("canvas")
        canvas.width = Math.round(bitmap.width * scale)
        canvas.height = Math.round(bitmap.height * scale)
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close?.()
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.85))
        if (!blob || blob.size >= file.size) return file
        const baseName = file.name.replace(/\.[^.]+$/, "") || "image"
        return new File([blob], `${baseName}.webp`, { type: "image/webp" })
    } catch {
        return file
    }
}

function buildServiceTree(services) {
    const nodes = Object.fromEntries(services.map((service) => [String(service.id), { ...service, children: [] }]))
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
                    <button type="button" className="service-tree-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? t("create.service.collapse", { name: node.name }) : t("create.service.expand", { name: node.name })}>
                        {open ? "▾" : "▸"}
                    </button>
                ) : <span className="service-tree-spacer" />}
                <button
                    type="button"
                    className={selected.includes(String(node.id)) ? "service-tree-item selected" : "service-tree-item"}
                    onClick={() => (hasChildren ? setOpen((current) => !current) : onSelect(node))}
                >
                    {node.name}
                </button>
            </div>
            {open && hasChildren && node.children.map((child) => (
                <ServiceNode key={child.id} node={child} level={level + 1} selected={selected} onSelect={onSelect} />
            ))}
        </div>
    )
}

function readDraft() {
    try {
        const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null")
        return draft && typeof draft === "object" ? draft : null
    } catch {
        return null
    }
}

function draftHasContent(draft) {
    if (!draft) return false
    const form = draft.form || {}
    return Boolean(form.title || form.description || form.price || form.location || draft.serviceIds?.length || draft.customServices?.length)
}

function Section({ step, title, hint, children, error }) {
    return (
        <section className={`cj-card ${error ? "has-error" : ""}`}>
            <header className="cj-card-head">
                <span className="cj-step" aria-hidden="true">{step}</span>
                <div>
                    <h2>{title}</h2>
                    {hint && <p>{hint}</p>}
                </div>
            </header>
            {children}
            {error && <div className="cj-error" role="alert">{error}</div>}
        </section>
    )
}

export default function CreateJob() {
    const navigate = useNavigate()
    const { jobId } = useParams()
    const isEdit = Boolean(jobId)
    const token = localStorage.getItem("token") || ""

    // A saved draft is restored only when creating (never over an existing job).
    const [initialDraft] = useState(() => (isEdit ? null : readDraft()))
    const [draftRestored, setDraftRestored] = useState(() => draftHasContent(initialDraft))

    const [services, setServices] = useState([])
    const [serviceSearch, setServiceSearch] = useState("")
    const [showCategories, setShowCategories] = useState(false)
    const [selectedServiceIds, setSelectedServiceIds] = useState(() => (initialDraft?.serviceIds || []).map(String))
    const [customServices, setCustomServices] = useState(() => initialDraft?.customServices || [])
    const [form, setForm] = useState(() => ({ ...EMPTY_FORM, ...(initialDraft?.form || {}) }))
    const [originalDeadline, setOriginalDeadline] = useState("")
    const [notice, setNotice] = useState(null)
    const [loading, setLoading] = useState(false)
    const [attempted, setAttempted] = useState(false)
    const [locationLoading, setLocationLoading] = useState(false)
    const [locationError, setLocationError] = useState("")
    const [images, setImages] = useState([])
    const [imageError, setImageError] = useState("")
    const [imageProcessing, setImageProcessing] = useState(false)
    const [dragOver, setDragOver] = useState(false)
    const [jobLoading, setJobLoading] = useState(isEdit)
    const [editBlocked, setEditBlocked] = useState("")
    const imageInputRef = useRef(null)
    const imagesRef = useRef(images)
    const descriptionRef = useRef(null)

    const setField = (name, value) => setForm((current) => ({ ...current, [name]: value }))
    const setLocation = (value, coordinates = null) => setForm((current) => ({
        ...current,
        location: value,
        location_latitude: coordinates?.latitude ?? null,
        location_longitude: coordinates?.longitude ?? null
    }))

    const filteredServices = useMemo(() => {
        const query = serviceSearch.trim().toLowerCase()
        if (!query) return services
        return services.filter((service) => service.name.toLowerCase().includes(query))
    }, [services, serviceSearch])
    const filteredServiceTree = useMemo(() => buildServiceTree(filteredServices), [filteredServices])
    const parentIds = useMemo(() => new Set(services.filter((service) => service.parent_id != null).map((service) => String(service.parent_id))), [services])
    const serviceName = (id) => services.find((service) => String(service.id) === String(id))?.name || t("create.service.fallbackName")
    const allServiceNames = [...selectedServiceIds.map(serviceName), ...customServices]

    useEffect(() => {
        const load = async () => {
            const result = await api("/services", { token })
            if (Array.isArray(result)) setServices(result)
        }
        load()
    }, [token])

    useEffect(() => {
        imagesRef.current = images
    }, [images])

    useEffect(() => () => {
        imagesRef.current.forEach((image) => {
            if (!image.existing) URL.revokeObjectURL(image.preview)
        })
    }, [])

    // Autosave the draft (text fields and services; photos cannot be stored).
    useEffect(() => {
        if (isEdit) return undefined
        const timer = setTimeout(() => {
            try {
                const draft = { form, serviceIds: selectedServiceIds, customServices, savedAt: Date.now() }
                if (draftHasContent(draft)) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
                else localStorage.removeItem(DRAFT_KEY)
            } catch {
                // Storage unavailable: the form still works, it just is not remembered.
            }
        }, 400)
        return () => clearTimeout(timer)
    }, [isEdit, form, selectedServiceIds, customServices])

    const discardDraft = () => {
        try {
            localStorage.removeItem(DRAFT_KEY)
        } catch {
            // ignore
        }
        setForm(EMPTY_FORM)
        setSelectedServiceIds([])
        setCustomServices([])
        setAttempted(false)
        setDraftRestored(false)
    }

    useEffect(() => {
        if (!jobId) return undefined
        let cancelled = false
        const loadJob = async () => {
            const job = await api(`/jobs/${jobId}`, { token })
            if (cancelled) return
            setJobLoading(false)
            if (!job?.ok) {
                setEditBlocked(job?.msg || t("create.edit.notFound"))
                return
            }
            let me = null
            try {
                me = JSON.parse(localStorage.getItem("user") || "null")
            } catch {
                me = null
            }
            if (String(job.user_id) !== String(me?.id)) {
                setEditBlocked(t("create.edit.notOwner"))
                return
            }
            if (String(job.status || "").toLowerCase() !== "active") {
                setEditBlocked(t("create.edit.notActive"))
                return
            }
            setForm({
                title: job.title || "",
                description: job.description || "",
                price: job.price != null ? String(job.price) : "",
                currency: job.currency || "UZS",
                location: job.location || "",
                location_latitude: job.location_latitude ?? null,
                location_longitude: job.location_longitude ?? null,
                deadline: job.deadline || ""
            })
            setOriginalDeadline(job.deadline || "")
            setSelectedServiceIds((job.service_ids || []).map(String))
            setCustomServices(job.custom_services || [])
            setImages((job.images || []).map((url) => ({
                id: url,
                url,
                existing: true,
                preview: /^https?:\/\//i.test(url) ? url : API_BASE + url
            })))
        }
        loadJob()
        return () => {
            cancelled = true
        }
    }, [jobId, token])

    // ----- images -----
    const addImages = async (fileList) => {
        const picked = Array.from(fileList || [])
        if (imageInputRef.current) imageInputRef.current.value = ""
        if (!picked.length) return

        setImageError("")
        const room = MAX_JOB_IMAGES - images.length
        if (room <= 0) {
            setImageError(t("create.images.tooMany", { count: MAX_JOB_IMAGES }))
            return
        }

        let error = picked.length > room ? t("create.images.tooMany", { count: MAX_JOB_IMAGES }) : ""
        let total = images.reduce((sum, image) => sum + (image.file?.size || 0), 0)
        const accepted = []

        setImageProcessing(true)
        for (const file of picked.slice(0, room)) {
            if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
                error = t("create.images.badType")
                continue
            }
            const prepared = await shrinkImage(file)
            if (prepared.size > MAX_JOB_IMAGE_BYTES) {
                error = t("create.images.tooBig")
                continue
            }
            if (total + prepared.size > MAX_TOTAL_UPLOAD_BYTES) {
                error = t("create.images.totalTooBig")
                continue
            }
            total += prepared.size
            accepted.push({
                id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                file: prepared,
                preview: URL.createObjectURL(prepared)
            })
        }
        setImageProcessing(false)

        if (accepted.length) setImages((current) => [...current, ...accepted])
        if (error) setImageError(error)
    }

    const removeImage = (id) => {
        setImages((current) => {
            const target = current.find((image) => image.id === id)
            if (target && !target.existing) URL.revokeObjectURL(target.preview)
            return current.filter((image) => image.id !== id)
        })
        setImageError("")
    }

    // When editing, the server keeps saved photos first and appends new ones,
    // so a photo can only move among photos of the same kind.
    const canSwap = (a, b) => Boolean(a && b) && (!isEdit || Boolean(a.existing) === Boolean(b.existing))
    const moveImage = (index, step) => {
        setImages((current) => {
            const target = index + step
            if (!canSwap(current[index], current[target])) return current
            const next = [...current]
            ;[next[index], next[target]] = [next[target], next[index]]
            return next
        })
    }
    const canBeCover = (image) => !isEdit || image.existing || !images.some((item) => item.existing)
    const makeCover = (index) => {
        setImages((current) => {
            const next = [...current]
            const [picked] = next.splice(index, 1)
            return [picked, ...next]
        })
    }

    // ----- validation -----
    const priceNumber = Number(form.price)
    const priceError = form.price !== "" && (!Number.isFinite(priceNumber) || priceNumber <= 0 || priceNumber > 100000000000)
        ? t("create.price.invalid")
        : ""
    const checklist = jobFormChecklist({
        services: selectedServiceIds.length + customServices.length,
        title: form.title,
        description: form.description,
        price: priceError ? "" : form.price,
        location: form.location,
        images: images.length
    })
    const missingRequired = checklist.filter((item) => item.required && !item.done)
    const progress = Math.round((checklist.filter((item) => item.done).length / checklist.length) * 100)
    const errors = attempted ? {
        service: missingRequired.some((item) => item.key === "service") ? t("create.errors.service") : "",
        title: missingRequired.some((item) => item.key === "title") ? t("create.errors.title") : "",
        description: missingRequired.some((item) => item.key === "description") ? t("create.errors.description") : "",
        price: priceError || (missingRequired.some((item) => item.key === "price") ? t("create.price.required") : ""),
        location: ""
    } : { price: priceError }

    // ----- location -----
    const detectLocation = () => {
        if (!navigator.geolocation) {
            setLocationError(t("create.geo.unsupported"))
            return
        }

        setLocationError("")
        setLocationLoading(true)
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude, accuracy } = position.coords
                if (accuracy > 5000) {
                    setLocationError(t("create.geo.tooImprecise", { km: formatNumber(Math.round(accuracy / 100) / 10) }))
                    setLocationLoading(false)
                    return
                }

                try {
                    const result = await resolveLocationCoordinates(latitude, longitude, token, api)
                    if (!result.ok) {
                        setLocationError(result.msg)
                        setLocationLoading(false)
                        return
                    }
                    setLocation(result.location, { latitude, longitude })
                    setLocationError(accuracy > 1000
                        ? t("create.geo.approximate", { meters: formatNumber(Math.round(accuracy)) })
                        : "")
                } catch {
                    setLocationError(t("create.geo.placeNameFailed"))
                }
                setLocationLoading(false)
            },
            (error) => {
                setLocationLoading(false)
                setLocationError({
                    1: t("create.geo.denied"),
                    2: t("create.geo.unavailable"),
                    3: t("create.geo.timeout")
                }[error.code] || t("create.geo.failed"))
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
        )
    }

    // ----- description helpers -----
    const insertTemplate = () => {
        const current = form.description.trimEnd()
        const template = t("create.details.template")
        const next = (current ? `${current}\n\n` : "") + template
        setField("description", next.slice(0, DESCRIPTION_MAX))
        requestAnimationFrame(() => {
            const element = descriptionRef.current
            if (!element) return
            element.focus()
            // Put the caret right after the first "- " so typing starts under the first heading.
            const caret = (current ? current.length + 2 : 0) + template.indexOf("\n- ") + 3
            element.setSelectionRange(caret, caret)
        })
    }

    const setDeadlineIn = (days) => {
        const date = new Date()
        date.setDate(date.getDate() + days)
        setField("deadline", toIsoDate(date))
    }

    // ----- submit -----
    const submit = async (event) => {
        event.preventDefault()
        setAttempted(true)
        setNotice(null)
        if (missingRequired.length || priceError) {
            setNotice({ tone: "warn", text: t("create.notice.fixFields") })
            requestAnimationFrame(() => document.querySelector(".cj-card.has-error")?.scrollIntoView({ behavior: "smooth", block: "center" }))
            return
        }

        if (locationLoading) {
            setNotice({ tone: "warn", text: t("create.notice.waitLocation") })
            return
        }

        setLoading(true)
        let resolvedLocation = form.location.trim()

        // Normally map and GPS selections are resolved immediately. This is a
        // compatibility fallback for older saved drafts with placeholder labels.
        if (
            form.location_latitude != null &&
            form.location_longitude != null &&
            ["", "Tanlangan joy", "Tanlangan nuqta"].includes(resolvedLocation)
        ) {
            try {
                const locationResult = await resolveLocationCoordinates(
                    form.location_latitude,
                    form.location_longitude,
                    token,
                    api
                )
                if (!locationResult.ok) {
                    const message = locationResult.msg
                    setLocationError(message)
                    setNotice({ tone: "warn", text: message })
                    setLoading(false)
                    return
                }
                resolvedLocation = locationResult.location
            } catch {
                const message = t("create.geo.placeNameFailed")
                setLocationError(message)
                setNotice({ tone: "warn", text: message })
                setLoading(false)
                return
            }
            setLocationError("")
            setForm((current) => ({ ...current, location: resolvedLocation }))
        }

        const payload = {
            service_id: selectedServiceIds.length ? Number(selectedServiceIds[0]) : null,
            service_ids: selectedServiceIds.map(Number),
            custom_service: customServices.join(", "),
            custom_services: customServices,
            title: form.title.trim(),
            description: form.description.trim(),
            price: priceNumber,
            currency: form.currency,
            location: resolvedLocation,
            location_latitude: form.location_latitude,
            location_longitude: form.location_longitude,
            deadline: form.deadline || ""
        }
        if (isEdit) payload.keep_images = images.filter((image) => image.existing).map((image) => image.url)

        const newImages = images.filter((image) => !image.existing)
        let body = payload
        if (newImages.length) {
            body = new FormData()
            body.append("payload", JSON.stringify(payload))
            newImages.forEach((image) => body.append("images", image.file, image.file.name))
        }

        const result = await api(isEdit ? `/job/${jobId}` : "/job", { method: isEdit ? "PATCH" : "POST", body, token })
        setLoading(false)

        if (result?.msg === "ok") {
            const notified = Number(result.notified_bidders || 0)
            if (!isEdit) {
                try {
                    localStorage.removeItem(DRAFT_KEY)
                } catch {
                    // ignore
                }
            }
            setNotice({
                tone: "ok",
                text: !isEdit
                    ? t("create.notice.posted")
                    : notified > 0
                        ? t("create.notice.savedNotified", { count: notified })
                        : t("create.notice.saved")
            })
            const targetId = isEdit ? jobId : result.id
            setTimeout(() => navigate(targetId ? `/jobs?job=${targetId}` : "/jobs"), notified > 0 ? 1600 : 800)
            return
        }

        setNotice({
            tone: "warn",
            text: result?.status === 413
                ? t("create.notice.imagesTooLarge")
                : result?.msg || (isEdit ? t("create.notice.saveFailed") : t("create.notice.postFailed"))
        })
    }

    if (isEdit && (jobLoading || editBlocked)) {
        return (
            <AppLayout title={t("create.page.editTitle")} subtitle={t("create.page.editSubtitle")}>
                <section className="card">
                    {jobLoading ? (
                        <div className="empty-state">{t("create.page.loadingJob")}</div>
                    ) : (
                        <div className="empty-state">
                            <p>{editBlocked}</p>
                            <button type="button" className="btn btn-secondary" onClick={() => navigate("/jobs")}>{t("create.page.backToJobs")}</button>
                        </div>
                    )}
                </section>
            </AppLayout>
        )
    }

    const previewJob = {
        id: "preview",
        title: form.title.trim() || t("create.preview.title"),
        description: form.description.trim() || t("create.preview.description"),
        price: form.price && !priceError ? priceNumber : null,
        currency: form.currency,
        location: form.location.trim(),
        location_latitude: form.location_latitude,
        location_longitude: form.location_longitude,
        deadline: form.deadline,
        service_name: allServiceNames.join(", "),
        status: "active",
        images: images.map((image) => image.preview),
        image_url: images[0]?.preview || "",
        image_count: images.length
    }
    const minDeadline = originalDeadline && originalDeadline < todayIso() ? originalDeadline : todayIso()

    return (
        <AppLayout
            title={isEdit ? t("create.page.editTitle") : t("create.page.newTitle")}
            subtitle={isEdit ? t("create.page.editSubtitle") : t("create.page.newSubtitle")}
        >
            {draftRestored && (
                <div className="cj-draft">
                    <span><Icon name="pencil" size={15} />{initialDraft?.savedAt ? t("create.draft.restoredAt", { date: formatDate(new Date(initialDraft.savedAt).toISOString()) }) : t("create.draft.restored")}</span>
                    <span className="cj-draft-actions">
                        <button type="button" onClick={() => setDraftRestored(false)}>{t("create.draft.continue")}</button>
                        <button type="button" onClick={discardDraft}>{t("create.draft.discard")}</button>
                    </span>
                </div>
            )}

            <form className="cj" onSubmit={submit} noValidate>
                <div className="cj-main">
                    <Section step="1" title={t("create.service.title")} hint={t("create.service.hint")} error={errors.service}>
                        <div className="cj-chips">
                            {selectedServiceIds.map((id) => (
                                <span className="cj-chip" key={id}>
                                    {serviceName(id)}
                                    <button type="button" onClick={() => setSelectedServiceIds(selectedServiceIds.filter((serviceId) => serviceId !== id))} aria-label={t("create.service.remove", { name: serviceName(id) })}><Icon name="x" size={12} strokeWidth={2.5} /></button>
                                </span>
                            ))}
                            {customServices.map((service, index) => (
                                <span className="cj-chip custom" key={service}>
                                    {service}
                                    <button type="button" onClick={() => setCustomServices(customServices.filter((_, i) => i !== index))} aria-label={t("create.service.remove", { name: service })}><Icon name="x" size={12} strokeWidth={2.5} /></button>
                                </span>
                            ))}
                        </div>
                        <div className="cj-service-search">
                            <input
                                className="input"
                                type="search"
                                placeholder={t("create.service.searchPlaceholder")}
                                value={serviceSearch}
                                onFocus={() => setShowCategories(true)}
                                onChange={(event) => {
                                    setServiceSearch(event.target.value)
                                    setShowCategories(true)
                                }}
                                aria-label={t("create.service.searchLabel")}
                            />
                            <button type="button" className="btn btn-secondary" onClick={() => { setShowCategories((current) => !current); setServiceSearch("") }} aria-expanded={showCategories}>
                                {showCategories ? t("create.service.close") : t("create.service.browse")}
                            </button>
                        </div>
                        {showCategories && (
                            <div className="service-tree cj-tree">
                                {serviceSearch.trim() ? (() => {
                                    const exact = filteredServices.filter((service) => !parentIds.has(String(service.id)))
                                    return exact.length ? exact.map((service) => (
                                        <button
                                            key={service.id}
                                            type="button"
                                            className={selectedServiceIds.includes(String(service.id)) ? "service-search-result selected" : "service-search-result"}
                                            onClick={() => {
                                                setSelectedServiceIds((current) => (current.includes(String(service.id)) ? current : [...current, String(service.id)]))
                                                setServiceSearch("")
                                                setShowCategories(false)
                                            }}
                                        >
                                            {service.name}
                                        </button>
                                    )) : (
                                        <div className="cj-tree-empty">
                                            <span>{t("create.service.notInList", { query: serviceSearch.trim() })}</span>
                                            <button
                                                type="button"
                                                className="btn btn-secondary"
                                                onClick={() => {
                                                    const custom = serviceSearch.trim()
                                                    setCustomServices((current) => (current.some((item) => item.toLowerCase() === custom.toLowerCase()) ? current : [...current, custom]))
                                                    setServiceSearch("")
                                                    setShowCategories(false)
                                                }}
                                            >
                                                {t("create.service.addCustom", { query: serviceSearch.trim() })}
                                            </button>
                                        </div>
                                    )
                                })() : filteredServiceTree.length ? filteredServiceTree.map((node) => (
                                    <ServiceNode
                                        key={node.id}
                                        node={node}
                                        level={0}
                                        selected={selectedServiceIds}
                                        onSelect={(picked) => {
                                            if (!selectedServiceIds.includes(String(picked.id))) setSelectedServiceIds([...selectedServiceIds, String(picked.id)])
                                            setShowCategories(false)
                                        }}
                                    />
                                )) : <div className="cj-tree-empty">{t("create.service.loading")}</div>}
                            </div>
                        )}
                    </Section>

                    <Section step="2" title={t("create.details.title")} hint={t("create.details.hint")} error={errors.title || errors.description}>
                        <label className="cj-field">
                            <span className="cj-label">{t("create.details.titleLabel")} <em>{form.title.length}/{TITLE_MAX}</em></span>
                            <input
                                className={`input ${errors.title ? "invalid" : ""}`}
                                placeholder={t("create.details.titlePlaceholder")}
                                value={form.title}
                                maxLength={TITLE_MAX}
                                onChange={(event) => setField("title", event.target.value)}
                                aria-invalid={Boolean(errors.title)}
                            />
                        </label>
                        <label className="cj-field">
                            <span className="cj-label">
                                {t("create.details.descriptionLabel")} <em>{form.description.length}/{DESCRIPTION_MAX}</em>
                            </span>
                            <textarea
                                ref={descriptionRef}
                                className={`textarea cj-textarea ${errors.description ? "invalid" : ""}`}
                                placeholder={t("create.details.descriptionPlaceholder")}
                                value={form.description}
                                maxLength={DESCRIPTION_MAX}
                                rows={7}
                                onChange={(event) => setField("description", event.target.value)}
                                aria-invalid={Boolean(errors.description)}
                            />
                        </label>
                        <div className="cj-inline-tools">
                            <button type="button" className="cj-link-btn" onClick={insertTemplate}><Icon name="plus" size={14} />{t("create.details.addSections")}</button>
                            {form.description.trim().length > 0 && form.description.trim().length < 30 && <span className="cj-soft">{t("create.details.charsLeft", { count: 30 - form.description.trim().length })}</span>}
                        </div>
                    </Section>

                    <Section step="3" title={t("create.images.title")} hint={t("create.images.hint", { max: MAX_JOB_IMAGES })}>
                        <div
                            className={`cj-drop ${dragOver ? "over" : ""} ${images.length >= MAX_JOB_IMAGES ? "full" : ""}`}
                            onDragOver={(event) => {
                                event.preventDefault()
                                if (!dragOver) setDragOver(true)
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={(event) => {
                                event.preventDefault()
                                setDragOver(false)
                                addImages(event.dataTransfer?.files)
                            }}
                        >
                            {images.length > 0 && (
                                <div className="cj-images">
                                    {images.map((image, index) => (
                                        <figure className="cj-image" key={image.id}>
                                            <img src={image.preview} alt={t("create.images.alt", { number: index + 1 })} />
                                            {index === 0 && <span className="cj-cover">{t("create.images.cover")}</span>}
                                            <div className="cj-image-tools">
                                                <button type="button" onClick={() => moveImage(index, -1)} disabled={!canSwap(images[index], images[index - 1])} aria-label={t("create.images.moveLeft")}><Icon name="chevronLeft" size={16} /></button>
                                                {index > 0 && <button type="button" onClick={() => makeCover(index)} disabled={!canBeCover(image)} title={canBeCover(image) ? t("create.images.makeCover") : t("create.images.coverSavedOnly")} aria-label={t("create.images.makeCover")}><Icon name="star" size={15} /></button>}
                                                <button type="button" onClick={() => moveImage(index, 1)} disabled={!canSwap(images[index], images[index + 1])} aria-label={t("create.images.moveRight")}><Icon name="chevronRight" size={16} /></button>
                                                <button type="button" className="danger" onClick={() => removeImage(image.id)} aria-label={t("create.images.remove")}><Icon name="x" size={15} /></button>
                                            </div>
                                        </figure>
                                    ))}
                                </div>
                            )}
                            {images.length < MAX_JOB_IMAGES && (
                                <button type="button" className="cj-drop-btn" onClick={() => imageInputRef.current?.click()} disabled={imageProcessing}>
                                    <span className="cj-drop-icon" aria-hidden="true"><Icon name="image" size={22} /></span>
                                    <strong>{imageProcessing ? t("create.images.preparing") : t("create.images.add")}</strong>
                                    <span>{t("create.images.dropHint", { added: images.length, max: MAX_JOB_IMAGES })}</span>
                                </button>
                            )}
                            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(event) => addImages(event.target.files)} />
                        </div>
                        {imageError && <div className="cj-error">{imageError}</div>}
                    </Section>

                    <Section step="4" title={t("create.price.sectionTitle")} error={errors.price}>
                        <div className="cj-row">
                            <label className="cj-field">
                                <span className="cj-label">{t("create.price.label")}</span>
                                <div className="cj-price">
                                    <input
                                        className={`input ${errors.price ? "invalid" : ""}`}
                                        type="number"
                                        inputMode="numeric"
                                        min="1"
                                        step="1000"
                                        placeholder={t("create.price.placeholder")}
                                        value={form.price}
                                        onChange={(event) => setField("price", event.target.value)}
                                        aria-invalid={Boolean(errors.price)}
                                    />
                                    <span className="cj-currency">{t("create.price.currency")}</span>
                                </div>
                                <span className="cj-soft">{form.price && !priceError ? formatMoney(form.price, form.currency) : t("create.price.hint")}</span>
                            </label>
                            <div className="cj-field cj-location-control">
                                <label className="cj-label" htmlFor="cj-job-location">{t("create.location.label")}</label>
                                <LocationInput
                                    id="cj-job-location"
                                    token={token}
                                    className="input cj-location-input"
                                    placeholder={t("create.location.placeholder")}
                                    value={form.location}
                                    initialPosition={
                                        form.location_latitude != null && form.location_longitude != null
                                            ? { latitude: Number(form.location_latitude), longitude: Number(form.location_longitude) }
                                            : null
                                    }
                                    onChange={(value) => {
                                        setLocation(value)
                                        setLocationError("")
                                    }}
                                    onMapSelect={(selection) => setLocation(selection.location, selection)}
                                    invalid={Boolean(errors.location)}
                                />
                                <div className="cj-location-meta">
                                    <button type="button" className="cj-location-detect" onClick={detectLocation} disabled={locationLoading} aria-busy={locationLoading}>
                                        <span className="cj-location-detect-icon" aria-hidden="true">⌖</span>
                                        <span>{locationLoading ? t("create.location.detecting") : t("create.location.detect")}</span>
                                    </button>
                                    <span className="cj-location-hint">{t("create.location.hint")}</span>
                                </div>
                                {locationError && <span className="cj-soft warn cj-location-error" role="status">{locationError}</span>}
                            </div>
                        </div>
                        <div className="cj-attribution">{t("create.location.attribution")}</div>
                    </Section>

                    <Section step="5" title={t("create.deadline.title")} hint={t("create.deadline.hint")}>
                        <div className="cj-deadline">
                            <input
                                className="input"
                                type="date"
                                value={form.deadline}
                                min={minDeadline}
                                max={maxDeadlineIso()}
                                onChange={(event) => setField("deadline", event.target.value)}
                                aria-label={t("create.deadline.dateLabel")}
                            />
                            <div className="cj-shortcuts" role="group" aria-label={t("create.deadline.shortcutsLabel")}>
                                {deadlineShortcuts().map((item) => (
                                    <button type="button" key={item.days} onClick={() => setDeadlineIn(item.days)}>{item.label}</button>
                                ))}
                                {form.deadline && <button type="button" className="clear" onClick={() => setField("deadline", "")}>{t("create.deadline.none")}</button>}
                            </div>
                        </div>
                        {originalDeadline && originalDeadline < todayIso() && form.deadline === originalDeadline && (
                            <div className="cj-soft warn">{t("create.deadline.expired")}</div>
                        )}
                    </Section>
                </div>

                <aside className="cj-side">
                    <div className="cj-side-inner">
                        <div className="cj-side-block">
                            <div className="cj-side-title">
                                <span>{t("create.side.previewTitle")}</span>
                                <small>{t("create.side.previewHint")}</small>
                            </div>
                            <JobCard job={previewJob} preview />
                        </div>

                        <div className="cj-side-block">
                            <div className="cj-side-title">
                                <span>{t("create.side.progress")}</span>
                                <small>{progress}%</small>
                            </div>
                            <div className="cj-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
                            <ul className="cj-checklist">
                                {checklist.map((item) => (
                                    <li key={item.key} className={item.done ? "done" : ""}>
                                        <span aria-hidden="true"><Icon name={item.done ? "check" : "circle"} size={13} strokeWidth={item.done ? 3 : 2} /></span>
                                        {item.label}{!item.required && <em> · {t("create.side.recommended")}</em>}
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {notice && <div className={`notice ${notice.tone}`} role="status">{notice.text}</div>}

                        <button className="btn btn-primary cj-submit" type="submit" disabled={loading || imageProcessing || locationLoading}>
                            {loading ? t("create.submit.sending") : isEdit ? t("create.submit.save") : t("create.submit.post")}
                        </button>
                        {!isEdit && <div className="cj-soft center">{t("create.draft.autosave")}</div>}

                        <details className="cj-tips">
                            <summary>{t("create.side.tipsTitle")}</summary>
                            <ul>
                                {tips().map(([title, text]) => <li key={title}><strong>{title}.</strong> {text}</li>)}
                            </ul>
                        </details>
                    </div>
                </aside>
            </form>
        </AppLayout>
    )
}
