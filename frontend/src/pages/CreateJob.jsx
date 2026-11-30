import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { maxDeadlineIso, todayIso } from "../deadline"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")

const MAX_JOB_IMAGES = 5
const MAX_JOB_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_TOTAL_UPLOAD_BYTES = 9.5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]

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
                    onClick={() => {
                        if (hasChildren) {
                            setOpen((current) => !current)
                        } else {
                            onSelect(node)
                        }
                    }}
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

export default function CreateJob() {
    const [services, setServices] = useState([])
    const [serviceSearch, setServiceSearch] = useState("")
    const [showCategories, setShowCategories] = useState(false)
    const [selectedServiceIds, setSelectedServiceIds] = useState([])
    const [customServices, setCustomServices] = useState([])
    const [form, setForm] = useState({
        service_id: "",
        title: "",
        description: "",
        price: "",
        currency: "UZS",
        location: "",
        deadline: ""
    })
    const [originalDeadline, setOriginalDeadline] = useState("")
    const [notice, setNotice] = useState("")
    const [loading, setLoading] = useState(false)
    const [priceError, setPriceError] = useState("")
    const [locationLoading, setLocationLoading] = useState(false)
    const [locationError, setLocationError] = useState("")
    const [images, setImages] = useState([])
    const [imageError, setImageError] = useState("")
    const [imageProcessing, setImageProcessing] = useState(false)
    const imageInputRef = useRef(null)
    const imagesRef = useRef(images)
    const navigate = useNavigate()
    const { jobId } = useParams()
    const isEdit = Boolean(jobId)
    const [jobLoading, setJobLoading] = useState(isEdit)
    const [editBlocked, setEditBlocked] = useState("")
    const token = localStorage.getItem("token") || ""
    const filteredServices = useMemo(() => {
        const query = serviceSearch.trim().toLowerCase()
        if (!query) return services

        return services.filter((service) => service.name.toLowerCase().includes(query))
    }, [services, serviceSearch])

    const filteredServiceTree = useMemo(() => buildServiceTree(filteredServices), [filteredServices])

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

    useEffect(() => {
        if (!jobId) return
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
                me = JSON.parse(localStorage.getItem("user") || localStorage.getItem("foydalanuvchi") || "null")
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
                service_id: "",
                title: job.title || "",
                description: job.description || "",
                price: job.price != null ? String(job.price) : "",
                currency: job.currency || "UZS",
                location: job.location || "",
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

    const canSubmit = useMemo(
        () =>
            (selectedServiceIds.length > 0 || customServices.length > 0) &&
            form.title.trim() &&
            form.description.trim() &&
            form.price &&
            !priceError &&
            form.location.trim(),
        [form, selectedServiceIds, customServices, priceError]
    )

    const detectLocation = () => {
        if (!navigator.geolocation) {
            setLocationError("Brauzeringiz joylashuvni aniqlashni qo'llab-quvvatlamaydi.")
            return
        }

        setLocationError("")
        setLocationLoading(true)

        let bestPosition = null
        let finished = false
        let watchId = null

        const finish = async (position) => {
            if (finished || !position) return
            finished = true

            if (watchId !== null) navigator.geolocation.clearWatch(watchId)

            const { latitude, longitude, accuracy } = position.coords

            if (accuracy > 5000) {
                setLocationError(
                    `Kompyuter joylashuvni juda noaniq aniqladi (taxminan ${Math.round(accuracy / 100) / 10} km). Windows'da Manzil Service va Wi-Fi joylashuvini yoqing yoki joylashuvni qo'lda kiriting.`
                )
                setLocationLoading(false)
                return
            }

            const result = await api(
                `/reverse-geocode?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`,
                { token }
            )

            if (result?.ok && result.location) {
                setForm((current) => ({ ...current, location: result.location }))
                setLocationError(
                    accuracy > 1000
                        ? `Joylashuv topildi, lekin aniqlik taxminan ${Math.round(accuracy)} metr.`
                        : ""
                )
            } else {
                setLocationError(result?.msg || "Joylashuv manzilini aniqlab bo'lmadi.")
            }

            setLocationLoading(false)
        }

        const handlePosition = (position) => {
            if (!bestPosition || position.coords.accuracy < bestPosition.coords.accuracy) {
                bestPosition = position
            }

            if (position.coords.accuracy <= 100) {
                finish(position)
            }
        }

        watchId = navigator.geolocation.watchPosition(
            handlePosition,
            (error) => {
                if (finished) return

                if (bestPosition) {
                    finish(bestPosition)
                    return
                }

                if (error.code === 1) {
                    setLocationError("Joylashuvga ruxsat berilmadi. Chrome va Windows sozlamalaridan ruxsat bering.")
                } else if (error.code === 2) {
                    setLocationError("Joylashuv aniqlanmadi. Windows Manzil Service va Wi-Fi'ni tekshiring.")
                } else if (error.code === 3) {
                    setLocationError("Joylashuvni aniqlash vaqti tugadi. Windows Manzil Service va Wi-Fi'ni tekshiring.")
                } else {
                    setLocationError("Joylashuvni aniqlashda xatolik yuz berdi.")
                }

                setLocationLoading(false)
                if (watchId !== null) navigator.geolocation.clearWatch(watchId)
            },
            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0
            }
        )

        setTimeout(() => {
            if (!finished) {
                if (bestPosition) {
                    finish(bestPosition)
                } else {
                    setLocationLoading(false)
                    setLocationError("Aniq joylashuv olinmadi. Windows Manzil Service yoqilganini tekshiring.")
                    if (watchId !== null) navigator.geolocation.clearWatch(watchId)
                }
            }
        }, 15000)
    }

    const submit = async (e) => {
        e.preventDefault()
        setNotice("")
        const price = Number(form.price)
        if (!Number.isFinite(price) || price <= 0 || price > 100000000000) {
            setPriceError("Narx 0 dan katta va 100 000 000 000 dan oshmasligi kerak.")
            return
        }

        setLoading(true)

        const payload = {
            service_id: selectedServiceIds.length ? Number(selectedServiceIds[0]) : null,
            service_ids: selectedServiceIds.map(Number),
            custom_service: customServices.join(", "),
            custom_services: customServices,
            title: form.title.trim(),
            description: form.description.trim(),
            price,
            currency: form.currency,
            location: form.location.trim(),
            deadline: form.deadline || ""
        }
        if (isEdit) {
            payload.keep_images = images.filter((image) => image.existing).map((image) => image.url)
        }

        const newImages = images.filter((image) => !image.existing)
        let body = payload
        if (newImages.length) {
            body = new FormData()
            body.append("payload", JSON.stringify(payload))
            newImages.forEach((image) => body.append("images", image.file, image.file.name))
        }

        const result = await api(isEdit ? `/job/${jobId}` : "/job", {
            method: isEdit ? "PATCH" : "POST",
            body,
            token
        })

        setLoading(false)

        if (result?.msg === "ok") {
            const notified = Number(result.notified_bidders || 0)
            setNotice(
                !isEdit
                    ? "Ish yaratildi"
                    : notified > 0
                        ? `O‘zgarishlar saqlandi. Taklif yuborgan ${notified} ta bajaruvchiga xabar berildi.`
                        : "O‘zgarishlar saqlandi"
            )
            setTimeout(() => navigate(isEdit ? `/jobs?job=${jobId}` : "/jobs"), notified > 0 ? 1600 : 700)
            return
        }

        setNotice(
            result?.status === 413
                ? "Rasmlar hajmi juda katta. Kamroq yoki kichikroq rasm tanlang."
                : result?.msg || (isEdit ? "Ishni saqlashda xato" : "Ish yaratishda xato")
        )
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

    return (
        <AppLayout
            title={isEdit ? "Ishni tahrirlash" : "Ish yaratish"}
            subtitle={isEdit ? "E’loningiz ma’lumotlarini yangilang." : "Xizmat kategoriyasini tanlab, yangi ish e’lon qiling."}
        >
            <div className="grid-2">
                <section className="card">
                    <h2>{isEdit ? "Ishni tahrirlash" : "Ish e’loni formasi"}</h2>
                    <p className="muted">Barcha maydonlarni to‘ldiring.</p>

                    {notice && <div className="notice ok" style={{ marginBottom: 14 }}>{notice}</div>}

                    <form className="form" onSubmit={submit}>
                        <div className="service-picker">
                            <div className="service-picker-title">
                                <div className="selected-services">
                                    {selectedServiceIds.map((id) => (
                                        <span className="selected-service-chip" key={id}>
                                            {services.find((service) => String(service.id) === String(id))?.name || "Xizmat"}
                                            <button type="button" onClick={() => setSelectedServiceIds(selectedServiceIds.filter((serviceId) => serviceId !== id))} aria-label="Sohani olib tashlash">×</button>
                                        </span>
                                    ))}
                                    {customServices.map((service, index) => (
                                        <span className="selected-service-chip" key={service}>
                                            {service}
                                            <button type="button" onClick={() => setCustomServices(customServices.filter((_, i) => i !== index))} aria-label="Sohani olib tashlash">×</button>
                                        </span>
                                    ))}
                                    {!selectedServiceIds.length && !customServices.length && <span>Xizmatni tanlang</span>}
                                </div>
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary service-select-button"
                                onClick={() => {
                                    setShowCategories((current) => !current)
                                    setServiceSearch("")
                                }}
                            >
                                {showCategories ? "Soha tanlashni yopish" : "Soha tanlang"}
                            </button>
                            {showCategories && (
                                <div className="service-search">
                                    <input
                                        autoFocus
                                        className="input"
                                        type="search"
                                        placeholder="Xizmat qidiring..."
                                        value={serviceSearch}
                                        onChange={(e) => setServiceSearch(e.target.value)}
                                    />
                                </div>
                            )}
                            <div className="service-tree">
                                {!showCategories && !serviceSearch.trim() ? (
                                    <div className="service-category-placeholder">
                                        Soha tanlash uchun yuqoridagi tugmani bosing
                                    </div>
                                ) : serviceSearch.trim() ? (
                                    (() => {
                                        const parentIds = new Set(
                                            services
                                                .filter((service) => service.parent_id != null)
                                                .map((service) => String(service.parent_id))
                                        )
                                        const exactServices = filteredServices.filter(
                                            (service) => !parentIds.has(String(service.id))
                                        )
                                        return exactServices.length ? exactServices.map((service) => (
                                            <button
                                                key={service.id}
                                                type="button"
                                                className={selectedServiceIds.includes(String(service.id)) ? "service-search-result selected" : "service-search-result"}
                                                onClick={() => {
                                                    setSelectedServiceIds((current) =>
                                                        current.includes(String(service.id)) ? current : [...current, String(service.id)]
                                                    )
                                                    setServiceSearch("")
                                                    setShowCategories(false)
                                                }}
                                            >
                                                {service.name}
                                            </button>
                                        )) : (
                                            <div>
                                                <div className="empty-state">Bunday xizmat topilmadi</div>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary"
                                                    style={{ marginTop: 10, width: "100%" }}
                                                    onClick={() => {
                                                        const customService = serviceSearch.trim()
                                                        if (!customService) return

                                                        setCustomServices((current) =>
                                                            current.some((item) => item.toLowerCase() === customService.toLowerCase())
                                                                ? current
                                                                : [...current, customService]
                                                        )
                                                        setServiceSearch("")
                                                        setShowCategories(false)
                                                    }}
                                                >
                                                    “{serviceSearch.trim()}” xizmatini qo‘shish
                                                </button>
                                            </div>
                                        )
                                    })()
                                ) : (
                                    filteredServiceTree.length ? filteredServiceTree.map((node) => (
                                        <ServiceNode
                                            key={node.id}
                                            node={node}
                                            level={0}
                                            selected={selectedServiceIds}
                                            onSelect={(node) => {
                                                if (!selectedServiceIds.includes(String(node.id))) setSelectedServiceIds([...selectedServiceIds, String(node.id)])
                                                setShowCategories(false)
                                            }}
                                        />
                                    )) : (
                                        <div className="empty-state">Bunday xizmat topilmadi</div>
                                    )
                                )}
                            </div>
                        </div>

                        <input
                            className="input"
                            placeholder="Sarlavha"
                            value={form.title}
                            onChange={(e) => setForm({ ...form, title: e.target.value })}
                        />

                        <textarea
                            className="textarea"
                            placeholder="Tavsif"
                            value={form.description}
                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                        />

                        <div className="job-image-picker">
                            <div className="job-image-picker-head">
                                <div>
                                    <strong>Rasmlar</strong>
                                    <span className="muted"> (ixtiyoriy, {images.length}/{MAX_JOB_IMAGES})</span>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => imageInputRef.current?.click()}
                                    disabled={images.length >= MAX_JOB_IMAGES || imageProcessing}
                                >
                                    {imageProcessing ? "Tayyorlanmoqda..." : "Rasm qo‘shish"}
                                </button>
                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    multiple
                                    hidden
                                    onChange={(e) => addImages(e.target.files)}
                                />
                            </div>
                            {images.length > 0 ? (
                                <div className="job-image-previews">
                                    {images.map((image) => (
                                        <div className="job-image-preview" key={image.id}>
                                            <img src={image.preview} alt="" />
                                            <button type="button" onClick={() => removeImage(image.id)} aria-label="Rasmni olib tashlash">×</button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="muted job-image-hint">Ish joyi, namuna yoki muammo rasmini qo‘shing. PNG, JPG yoki WEBP.</div>
                            )}
                            {imageError && <div className="field-error">{imageError}</div>}
                        </div>

                        <label className="deadline-field">
                            <span>Muddat <span className="muted">(ixtiyoriy)</span></span>
                            <div className="deadline-input-row">
                                <input
                                    className="input"
                                    type="date"
                                    value={form.deadline}
                                    min={originalDeadline && originalDeadline < todayIso() ? originalDeadline : todayIso()}
                                    max={maxDeadlineIso()}
                                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                                />
                                {form.deadline && (
                                    <button type="button" className="btn btn-secondary" onClick={() => setForm({ ...form, deadline: "" })}>
                                        Tozalash
                                    </button>
                                )}
                            </div>
                            <span className="muted deadline-hint">
                                {originalDeadline && originalDeadline < todayIso() && form.deadline === originalDeadline
                                    ? "Muddat o‘tgan: e’lon boshqalarga ko‘rinmaydi. Yangi sana tanlang."
                                    : "Shu sanadan keyin e’lon yangi takliflar uchun yopiladi."}
                            </span>
                        </label>

                        <div className="form-row">
                            <div className="price-field">
                                <div className="price-input-row">
                                    <input
                                        className="input"
                                        type="number"
                                        min="0.01"
                                        max="100000000000"
                                        step="0.01"
                                        placeholder="Narx"
                                        value={form.price}
                                        onChange={(e) => {
                                            const value = e.target.value
                                            setForm({ ...form, price: value })
                                            const number = Number(value)
                                            if (!value || !Number.isFinite(number) || number <= 0 || number > 100000000000) {
                                                setPriceError("Narx 0 dan katta va 100 000 000 000 dan oshmasligi kerak.")
                                            } else {
                                                setPriceError("")
                                            }
                                        }}
                                        required
                                    />
                                    <select
                                        className="input currency-select"
                                        value={form.currency}
                                        onChange={(e) => setForm({ ...form, currency: e.target.value })}
                                    >
                                        <option value="UZS">UZS — So‘m</option>
                                    </select>
                                </div>
                                {priceError && <div className="field-error">{priceError}</div>}
                            </div>
                            <div className="location-field">
                                <div className="location-input-row">
                                    <input
                                        className="input"
                                        placeholder="Manzil"
                                        value={form.location}
                                        onChange={(e) => {
                                            setForm({ ...form, location: e.target.value })
                                            setLocationError("")
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-secondary detect-location-button"
                                        onClick={detectLocation}
                                        disabled={locationLoading}
                                    >
                                        {locationLoading ? "Aniqlanmoqda..." : "Joylashuvimni aniqlash"}
                                    </button>
                                </div>
                                {locationError && <div className="location-error">{locationError}</div>}
                                <div className="location-attribution">
                                    Manzil ma’lumoti: © OpenStreetMap hissadorlari
                                </div>
                            </div>
                        </div>

                        <button className="btn btn-primary" disabled={!canSubmit || loading || imageProcessing}>
                            {loading ? "Yuborilmoqda..." : isEdit ? "Saqlash" : "Joylashtirish"}
                        </button>
                    </form>
                </section>

                <aside className="card job-tips-card">
                    <h3>Yaxshi e’lon uchun qo‘llanma</h3>
                    <p className="muted">Mutaxassis sizning vazifangizni tez tushunishi va mos taklif berishi uchun quyidagilarni yozing.</p>
                    <div className="tips-list">
                        <div className="tip-item">
                            <strong>Aniq sarlavha yozing</strong>
                            <span>Natijani aniq ayting. Masalan: “React’da landing page yaratish” yoki “Logo uchun 3 ta variant tayyorlash”.</span>
                        </div>
                        <div className="tip-item">
                            <strong>Vazifani batafsil tushuntiring</strong>
                            <span>Vazifa, kutilayotgan natija, kerakli format va muhim talablarni yozing. Keraksiz umumiy gaplarni kamaytiring.</span>
                        </div>
                        <div className="tip-item">
                            <strong>To‘g‘ri xizmatni tanlang</strong>
                            <span>Eng mos sohani tanlang. Mos soha e’loningizni kerakli mutaxassislarga ko‘rsatishga yordam beradi.</span>
                        </div>
                        <div className="tip-item">
                            <strong>Realistik narx belgilang</strong>
                            <span>Budjetni ish hajmi va murakkabligiga mos qo‘ying. Zarur bo‘lsa, narx kelishilishini tavsifda yozing.</span>
                        </div>
                        <div className="tip-item">
                            <strong>Manzilni ko‘rsating</strong>
                            <span>Oflayn ish bo‘lsa, hududni ko‘rsating. Keraksiz darajada aniq shaxsiy manzilni yozmang.</span>
                        </div>
                        <div className="tip-item">
                            <strong>Muddatni ayting</strong>
                            <span>Muddat muhim bo‘lsa, boshlanish yoki topshirish vaqtini tavsifda aniq ko‘rsating.</span>
                        </div>
                        <div className="tip-item">
                            <strong>Kelishuvni aniq qiling</strong>
                            <span>Masalan: React, Python, Photoshop, kerakli fayl formati, tajriba darajasi yoki topshirish formati.</span>
                        </div>
                    </div>
                </aside>
            </div>
        </AppLayout>
    )
}