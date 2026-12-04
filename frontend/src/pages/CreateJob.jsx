import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { maxDeadlineIso, toIsoDate, todayIso } from "../deadline"
import JobCard from "../jobs/JobCard"
import LocationInput from "../components/LocationInput"
import { formatDate, formatPrice, jobFormChecklist } from "../jobs/jobFormat"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")

const MAX_JOB_IMAGES = 5
const MAX_JOB_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_TOTAL_UPLOAD_BYTES = 9.5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
const TITLE_MAX = 160
const DESCRIPTION_MAX = 5000
const DRAFT_KEY = "finjob-job-draft"
const EMPTY_FORM = { title: "", description: "", price: "", currency: "UZS", location: "", location_latitude: null, location_longitude: null, deadline: "" }
const LOCATION_SHORTCUTS = ["Toshkent shahri", "Andijon", "Buxoro", "Farg‘ona", "Jizzax", "Guliston", "Navoiy", "Namangan", "Nukus", "Qarshi", "Samarqand", "Termiz", "Urganch", "Xiva"]
const DEADLINE_SHORTCUTS = [
    { label: "3 kun", days: 3 },
    { label: "1 hafta", days: 7 },
    { label: "2 hafta", days: 14 },
    { label: "1 oy", days: 30 }
]
const DESCRIPTION_TEMPLATE = "Vazifa:\n- \n\nTalablar:\n- \n\nKutilayotgan natija:\n- \n\nQo‘shimcha:\n- "
const TIPS = [
    ["Aniq sarlavha", "Natijani ayting: “Oshxona jo‘mragini almashtirish”, “Logo uchun 3 ta variant”."],
    ["Batafsil tavsif", "Vazifa, talablar, kutilgan natija va format — mutaxassis aniq narx aytishi osonlashadi."],
    ["Realistik narx", "Budjetni ish hajmiga mos qo‘ying. Kelishsa bo‘ladigan bo‘lsa, tavsifda yozing."],
    ["Xavfsiz manzil", "Hudud yoki mahallani yozing — to‘liq uy manzilini e’londa ko‘rsatmang."],
    ["Rasm qo‘shing", "Rasmli e’lonlar ko‘proq taklif oladi: ish joyi, namuna yoki muammo rasmi."]
]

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
                    <button type="button" className="service-tree-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${node.name} bo‘limini ${open ? "yopish" : "ochish"}`}>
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
    const serviceName = (id) => services.find((service) => String(service.id) === String(id))?.name || "Xizmat"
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
                setEditBlocked(job?.msg || "Ish topilmadi.")
                return
            }
            let me = null
            try {
                me = JSON.parse(localStorage.getItem("user") || "null")
            } catch {
                me = null
            }
            if (String(job.user_id) !== String(me?.id)) {
                setEditBlocked("Faqat o‘zingiz yaratgan ishni tahrirlashingiz mumkin.")
                return
            }
            if (String(job.status || "").toLowerCase() !== "active") {
                setEditBlocked("Ish qabul qilingandan keyin uni tahrirlab bo‘lmaydi.")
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
            setImageError(`Ko‘pi bilan ${MAX_JOB_IMAGES} ta rasm qo‘shish mumkin.`)
            return
        }

        let error = picked.length > room ? `Ko‘pi bilan ${MAX_JOB_IMAGES} ta rasm qo‘shish mumkin.` : ""
        let total = images.reduce((sum, image) => sum + (image.file?.size || 0), 0)
        const accepted = []

        setImageProcessing(true)
        for (const file of picked.slice(0, room)) {
            if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
                error = "Faqat PNG, JPG yoki WEBP rasm yuklash mumkin."
                continue
            }
            const prepared = await shrinkImage(file)
            if (prepared.size > MAX_JOB_IMAGE_BYTES) {
                error = "Har bir rasm hajmi 5 MB dan oshmasligi kerak."
                continue
            }
            if (total + prepared.size > MAX_TOTAL_UPLOAD_BYTES) {
                error = "Rasmlarning umumiy hajmi juda katta. Kichikroq rasm tanlang."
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
        ? "Narx 0 dan katta va 100 000 000 000 dan oshmasligi kerak."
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
        service: missingRequired.some((item) => item.key === "service") ? "Kamida bitta soha tanlang." : "",
        title: missingRequired.some((item) => item.key === "title") ? "Sarlavha kamida 8 belgidan iborat bo‘lsin." : "",
        description: missingRequired.some((item) => item.key === "description") ? "Tavsifni batafsilroq yozing (kamida 30 belgi)." : "",
        price: priceError || (missingRequired.some((item) => item.key === "price") ? "Narxni kiriting." : ""),
        location: missingRequired.some((item) => item.key === "location") ? "Manzilni kiriting yoki aniqlang." : ""
    } : { price: priceError }

    // ----- location -----
    const detectLocation = () => {
        if (!navigator.geolocation) {
            setLocationError("Brauzeringiz joylashuvni aniqlashni qo‘llab-quvvatlamaydi.")
            return
        }

        setLocationError("")
        setLocationLoading(true)
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude, accuracy } = position.coords
                if (accuracy > 5000) {
                    setLocationError(`Joylashuv juda noaniq (taxminan ${Math.round(accuracy / 100) / 10} km). Manzilni qo‘lda tanlang.`)
                    setLocationLoading(false)
                    return
                }

                try {
                    const result = await api(
                        `/location-reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`,
                        { token }
                    )
                    if (!result?.ok || !result.location || ["Tanlangan joy", "Tanlangan nuqta"].includes(result.location)) {
                        setLocationError(result?.msg || "Yaqin atrofdagi joy nomini aniqlab bo‘lmadi. Qayta urinib ko‘ring yoki manzilni qo‘lda kiriting.")
                        setLocationLoading(false)
                        return
                    }
                    setLocation(result.location, { latitude, longitude })
                    setLocationError(accuracy > 1000
                        ? `Joylashuv taxminan ${Math.round(accuracy)} metr aniqlikda topildi. Manzilni tekshirib oling.`
                        : "")
                } catch {
                    setLocationError("Yaqin joy nomini aniqlab bo‘lmadi. Internet aloqasini tekshiring va qayta urinib ko‘ring.")
                }
                setLocationLoading(false)
            },
            (error) => {
                setLocationLoading(false)
                setLocationError({
                    1: "Joylashuvga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering.",
                    2: "Qurilma joylashuvni aniqlay olmadi. GPS yoki joylashuv xizmatini tekshiring.",
                    3: "Joylashuvni aniqlash vaqti tugadi. Qaytadan urinib ko‘ring."
                }[error.code] || "Joylashuvni aniqlashda xatolik yuz berdi.")
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
        )
    }

    // ----- description helpers -----
    const insertTemplate = () => {
        const current = form.description.trimEnd()
        const next = (current ? `${current}\n\n` : "") + DESCRIPTION_TEMPLATE
        setField("description", next.slice(0, DESCRIPTION_MAX))
        requestAnimationFrame(() => {
            const element = descriptionRef.current
            if (!element) return
            element.focus()
            const caret = (current ? current.length + 2 : 0) + "Vazifa:\n- ".length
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
            setNotice({ tone: "warn", text: "Ba’zi maydonlar to‘ldirilmagan. Qizil bilan belgilangan joylarni tekshiring." })
            requestAnimationFrame(() => document.querySelector(".cj-card.has-error")?.scrollIntoView({ behavior: "smooth", block: "center" }))
            return
        }

        if (locationLoading) {
            setNotice({ tone: "warn", text: "Joylashuv aniqlanishini kuting." })
            return
        }

        setLoading(true)
        let resolvedLocation = form.location.trim()

        // Resolve the nearest named place only at submission time. While the
        // user is choosing a pin, the app stores coordinates without geocoding.
        if (
            form.location_latitude != null &&
            form.location_longitude != null &&
            ["", "Tanlangan joy", "Tanlangan nuqta"].includes(resolvedLocation)
        ) {
            try {
                const locationResult = await api(
                    `/location-reverse?lat=${encodeURIComponent(form.location_latitude)}&lon=${encodeURIComponent(form.location_longitude)}`,
                    { token }
                )
                if (!locationResult?.ok || !locationResult.location || locationResult.location === "Tanlangan joy") {
                    const message = locationResult?.msg || "Yaqin atrofda nomlangan joy topilmadi. Xaritadan boshqa nuqtani tanlang yoki manzilni qo‘lda kiriting."
                    setLocationError(message)
                    setNotice({ tone: "warn", text: message })
                    setLoading(false)
                    return
                }
                resolvedLocation = locationResult.location
            } catch {
                const message = "Yaqin joy nomini aniqlab bo‘lmadi. Internet aloqasini tekshiring va qayta urinib ko‘ring."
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
                    ? "E’lon joylandi! Hozir uni ishlar ro‘yxatida ochamiz."
                    : notified > 0
                        ? `O‘zgarishlar saqlandi. Taklif yuborgan ${notified} ta bajaruvchiga xabar berildi.`
                        : "O‘zgarishlar saqlandi."
            })
            const targetId = isEdit ? jobId : result.id
            setTimeout(() => navigate(targetId ? `/jobs?job=${targetId}` : "/jobs"), notified > 0 ? 1600 : 800)
            return
        }

        setNotice({
            tone: "warn",
            text: result?.status === 413
                ? "Rasmlar hajmi juda katta. Kamroq yoki kichikroq rasm tanlang."
                : result?.msg || (isEdit ? "Ishni saqlashda xato yuz berdi." : "Ish yaratishda xato yuz berdi.")
        })
    }

    if (isEdit && (jobLoading || editBlocked)) {
        return (
            <AppLayout title="Ishni tahrirlash" subtitle="E’loningiz ma’lumotlarini yangilang.">
                <section className="card">
                    {jobLoading ? (
                        <div className="empty-state">Ish ma’lumotlari yuklanmoqda...</div>
                    ) : (
                        <div className="empty-state">
                            <p>{editBlocked}</p>
                            <button type="button" className="btn btn-secondary" onClick={() => navigate("/jobs")}>Ishlarga qaytish</button>
                        </div>
                    )}
                </section>
            </AppLayout>
        )
    }

    const previewJob = {
        id: "preview",
        title: form.title.trim() || "E’lon sarlavhasi",
        description: form.description.trim() || "Tavsif shu yerda ko‘rinadi.",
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
            title={isEdit ? "Ishni tahrirlash" : "Ish e’lon qilish"}
            subtitle={isEdit ? "E’loningiz ma’lumotlarini yangilang." : "Bir necha qadamda e’lon joylang — mutaxassislar o‘z takliflarini yuborishadi."}
        >
            {draftRestored && (
                <div className="cj-draft">
                    <span>📝 Oldingi qoralamangiz tiklandi{initialDraft?.savedAt ? ` (${formatDate(new Date(initialDraft.savedAt).toISOString())})` : ""}. Rasmlarni qaytadan qo‘shing.</span>
                    <span className="cj-draft-actions">
                        <button type="button" onClick={() => setDraftRestored(false)}>Davom etish</button>
                        <button type="button" onClick={discardDraft}>Qoralamani o‘chirish</button>
                    </span>
                </div>
            )}

            <form className="cj" onSubmit={submit} noValidate>
                <div className="cj-main">
                    <Section step="1" title="Soha" hint="E’lon qaysi mutaxassislarga ko‘rsatilishini belgilaydi. Bir nechtasini tanlash mumkin." error={errors.service}>
                        <div className="cj-chips">
                            {selectedServiceIds.map((id) => (
                                <span className="cj-chip" key={id}>
                                    {serviceName(id)}
                                    <button type="button" onClick={() => setSelectedServiceIds(selectedServiceIds.filter((serviceId) => serviceId !== id))} aria-label={`${serviceName(id)} sohasini olib tashlash`}>×</button>
                                </span>
                            ))}
                            {customServices.map((service, index) => (
                                <span className="cj-chip custom" key={service}>
                                    {service}
                                    <button type="button" onClick={() => setCustomServices(customServices.filter((_, i) => i !== index))} aria-label={`${service} sohasini olib tashlash`}>×</button>
                                </span>
                            ))}
                        </div>
                        <div className="cj-service-search">
                            <input
                                className="input"
                                type="search"
                                placeholder="Sohani qidiring: santexnik, dizayn, tarjima..."
                                value={serviceSearch}
                                onFocus={() => setShowCategories(true)}
                                onChange={(event) => {
                                    setServiceSearch(event.target.value)
                                    setShowCategories(true)
                                }}
                                aria-label="Sohani qidirish"
                            />
                            <button type="button" className="btn btn-secondary" onClick={() => { setShowCategories((current) => !current); setServiceSearch("") }} aria-expanded={showCategories}>
                                {showCategories ? "Yopish" : "Ro‘yxatdan tanlash"}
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
                                            <span>“{serviceSearch.trim()}” ro‘yxatda yo‘q.</span>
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
                                                “{serviceSearch.trim()}” sohasini qo‘shish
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
                                )) : <div className="cj-tree-empty">Sohalar yuklanmoqda...</div>}
                            </div>
                        )}
                    </Section>

                    <Section step="2" title="Ish tafsilotlari" hint="Mutaxassis vazifani qanchalik aniq tushunsa, taklif shunchalik to‘g‘ri bo‘ladi." error={errors.title || errors.description}>
                        <label className="cj-field">
                            <span className="cj-label">Sarlavha <em>{form.title.length}/{TITLE_MAX}</em></span>
                            <input
                                className={`input ${errors.title ? "invalid" : ""}`}
                                placeholder="Masalan: Oshxonadagi jo‘mrakni almashtirish"
                                value={form.title}
                                maxLength={TITLE_MAX}
                                onChange={(event) => setField("title", event.target.value)}
                                aria-invalid={Boolean(errors.title)}
                            />
                        </label>
                        <label className="cj-field">
                            <span className="cj-label">
                                Tavsif <em>{form.description.length}/{DESCRIPTION_MAX}</em>
                            </span>
                            <textarea
                                ref={descriptionRef}
                                className={`textarea cj-textarea ${errors.description ? "invalid" : ""}`}
                                placeholder="Nima qilish kerak, qanday talablar bor, natija qanday bo‘lishi kerak..."
                                value={form.description}
                                maxLength={DESCRIPTION_MAX}
                                rows={7}
                                onChange={(event) => setField("description", event.target.value)}
                                aria-invalid={Boolean(errors.description)}
                            />
                        </label>
                        <div className="cj-inline-tools">
                            <button type="button" className="cj-link-btn" onClick={insertTemplate}>＋ Tuzilma qo‘shish (Vazifa · Talablar · Natija)</button>
                            {form.description.trim().length > 0 && form.description.trim().length < 30 && <span className="cj-soft">Yana {30 - form.description.trim().length} ta belgi yozing</span>}
                        </div>
                    </Section>

                    <Section step="3" title="Rasmlar" hint={`Ixtiyoriy, ${MAX_JOB_IMAGES} tagacha. Birinchi rasm e’lon muqovasi bo‘ladi.`}>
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
                                            <img src={image.preview} alt={`Rasm ${index + 1}`} />
                                            {index === 0 && <span className="cj-cover">Muqova</span>}
                                            <div className="cj-image-tools">
                                                <button type="button" onClick={() => moveImage(index, -1)} disabled={!canSwap(images[index], images[index - 1])} aria-label="Chapga surish">‹</button>
                                                {index > 0 && <button type="button" onClick={() => makeCover(index)} disabled={!canBeCover(image)} title={canBeCover(image) ? "Muqova qilish" : "Avval saqlangan rasmlar muqova bo‘ladi"} aria-label="Muqova qilish">★</button>}
                                                <button type="button" onClick={() => moveImage(index, 1)} disabled={!canSwap(images[index], images[index + 1])} aria-label="O‘ngga surish">›</button>
                                                <button type="button" className="danger" onClick={() => removeImage(image.id)} aria-label="Rasmni olib tashlash">×</button>
                                            </div>
                                        </figure>
                                    ))}
                                </div>
                            )}
                            {images.length < MAX_JOB_IMAGES && (
                                <button type="button" className="cj-drop-btn" onClick={() => imageInputRef.current?.click()} disabled={imageProcessing}>
                                    <span className="cj-drop-icon" aria-hidden="true">🖼</span>
                                    <strong>{imageProcessing ? "Rasmlar tayyorlanmoqda..." : "Rasm qo‘shish"}</strong>
                                    <span>yoki shu yerga sudrab tashlang · PNG, JPG, WEBP · {images.length}/{MAX_JOB_IMAGES}</span>
                                </button>
                            )}
                            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(event) => addImages(event.target.files)} />
                        </div>
                        {imageError && <div className="cj-error">{imageError}</div>}
                    </Section>

                    <Section step="4" title="Narx va manzil" error={errors.price || errors.location}>
                        <div className="cj-row">
                            <label className="cj-field">
                                <span className="cj-label">Budjet</span>
                                <div className="cj-price">
                                    <input
                                        className={`input ${errors.price ? "invalid" : ""}`}
                                        type="number"
                                        inputMode="numeric"
                                        min="1"
                                        step="1000"
                                        placeholder="Masalan: 250000"
                                        value={form.price}
                                        onChange={(event) => setField("price", event.target.value)}
                                        aria-invalid={Boolean(errors.price)}
                                    />
                                    <span className="cj-currency">so‘m</span>
                                </div>
                                <span className="cj-soft">{form.price && !priceError ? `${formatPrice(form.price)} so‘m` : "Taxminiy narx — mutaxassislar o‘z narxini taklif qilishi mumkin."}</span>
                            </label>
                            <div className="cj-field cj-location-control">
                                <label className="cj-label" htmlFor="cj-job-location">Manzil</label>
                                <LocationInput
                                    id="cj-job-location"
                                    token={token}
                                    className="input cj-location-input"
                                    placeholder="Shahar, tuman yoki viloyat"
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
                                        <span>{locationLoading ? "Joylashuv aniqlanmoqda..." : "Joylashuvimni aniqlash"}</span>
                                    </button>
                                    <span className="cj-location-hint">Shahar yoki tumanni ko‘rsatish yetarli. Uy manzilingizni kiritmang.</span>
                                </div>
                                <div className="cj-location-quick">
                                    <span className="cj-location-quick-label">Tez tanlash</span>
                                    <div className="cj-location-chips">
                                        {LOCATION_SHORTCUTS.map((location) => (
                                            <button
                                                key={location}
                                                type="button"
                                                className={`cj-location-chip${form.location === location ? " selected" : ""}`}
                                                aria-pressed={form.location === location}
                                                onClick={() => {
                                                    setLocation(location)
                                                    setLocationError("")
                                                }}
                                            >
                                                {location}
                                                {form.location === location && <span aria-hidden="true">✓</span>}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                {locationError && <span className="cj-soft warn cj-location-error" role="status">{locationError}</span>}
                            </div>
                        </div>
                        <div className="cj-attribution">Manzil ma’lumoti: © OpenStreetMap hissadorlari</div>
                    </Section>

                    <Section step="5" title="Muddat" hint="Ixtiyoriy. Shu sanadan keyin e’lon yangi takliflar uchun yopiladi.">
                        <div className="cj-deadline">
                            <input
                                className="input"
                                type="date"
                                value={form.deadline}
                                min={minDeadline}
                                max={maxDeadlineIso()}
                                onChange={(event) => setField("deadline", event.target.value)}
                                aria-label="Muddat sanasi"
                            />
                            <div className="cj-shortcuts" role="group" aria-label="Tezkor muddatlar">
                                {DEADLINE_SHORTCUTS.map((item) => (
                                    <button type="button" key={item.days} onClick={() => setDeadlineIn(item.days)}>{item.label}</button>
                                ))}
                                {form.deadline && <button type="button" className="clear" onClick={() => setField("deadline", "")}>Muddatsiz</button>}
                            </div>
                        </div>
                        {originalDeadline && originalDeadline < todayIso() && form.deadline === originalDeadline && (
                            <div className="cj-soft warn">Muddat o‘tgan: e’lon boshqalarga ko‘rinmaydi. Yangi sana tanlang.</div>
                        )}
                    </Section>
                </div>

                <aside className="cj-side">
                    <div className="cj-side-inner">
                        <div className="cj-side-block">
                            <div className="cj-side-title">
                                <span>Ko‘rinishi</span>
                                <small>Ro‘yxatda shunday chiqadi</small>
                            </div>
                            <JobCard job={previewJob} preview />
                        </div>

                        <div className="cj-side-block">
                            <div className="cj-side-title">
                                <span>Tayyorlik</span>
                                <small>{progress}%</small>
                            </div>
                            <div className="cj-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
                            <ul className="cj-checklist">
                                {checklist.map((item) => (
                                    <li key={item.key} className={item.done ? "done" : ""}>
                                        <span aria-hidden="true">{item.done ? "✓" : "○"}</span>
                                        {item.label}{!item.required && <em> · tavsiya</em>}
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {notice && <div className={`notice ${notice.tone}`} role="status">{notice.text}</div>}

                        <button className="btn btn-primary cj-submit" type="submit" disabled={loading || imageProcessing || locationLoading}>
                            {loading ? "Yuborilmoqda..." : isEdit ? "O‘zgarishlarni saqlash" : "E’lonni joylash"}
                        </button>
                        {!isEdit && <div className="cj-soft center">Qoralama avtomatik saqlanadi.</div>}

                        <details className="cj-tips">
                            <summary>Yaxshi e’lon uchun maslahatlar</summary>
                            <ul>
                                {TIPS.map(([title, text]) => <li key={title}><strong>{title}.</strong> {text}</li>)}
                            </ul>
                        </details>
                    </div>
                </aside>
            </form>
        </AppLayout>
    )
}
