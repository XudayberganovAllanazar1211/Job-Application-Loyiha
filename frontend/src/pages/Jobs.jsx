import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { JobImageGallery } from "../components/JobImages"
import JobCard from "../jobs/JobCard"
import { formatDate, formatMoney, formatTimeAgo, jobServices, personName, proposalHighlights, similarJobs, statusLabel } from "../jobs/jobFormat"
import { revealOnNarrowScreen } from "../mobile"
import EditedChip from "../components/EditedChip"
import DeadlineChip from "../components/DeadlineChip"
import { daysUntil } from "../deadline"
import { useNow } from "../useNow"
import LocationInput from "../components/LocationInput"
import { matchesLocationQuery } from "../components/locationUtils"
import { distanceKm } from "../jobs/location"


const FILTER_STORAGE_KEY = "finjob-job-filters"

const PRICE_PRESETS = [
    { label: "100 000 gacha", min: "", max: "100000" },
    { label: "100 000 – 500 000", min: "100000", max: "500000" },
    { label: "500 000 – 1 mln", min: "500000", max: "1000000" },
    { label: "1 mln dan ortiq", min: "1000000", max: "" }
]

const SORT_OPTIONS = [
    { value: "match", label: "Menga mosligi" },
    { value: "newest", label: "Eng yangilari" },
    { value: "oldest", label: "Eng eskilari" },
    { value: "price_desc", label: "Narx: qimmatdan arzonga" },
    { value: "price_asc", label: "Narx: arzondan qimmatga" },
    { value: "deadline", label: "Muddati yaqinlari" },
    { value: "distance", label: "Masofa: eng yaqini" },
    { value: "competition", label: "Kam taklif berilganlar" }
]

const TIME_LABELS = { today: "Bugun qo‘shilgan", three_days: "Oxirgi 3 kun", week: "Oxirgi hafta", month: "Oxirgi oy" }
const DEADLINE_LABELS = { three_days: "3 kunda tugaydi", week: "7 kunda tugaydi", none: "Muddatsiz" }
const OWNER_LABELS = { others: "Boshqalarning e’lonlari", mine: "Mening e’lonlarim", working: "Men bajarayotganlar" }
const PROPOSAL_LABELS = { none: "Taklifsiz", few: "5 tadan kam taklif" }

function loadSavedFilters() {
    try {
        const saved = JSON.parse(localStorage.getItem(FILTER_STORAGE_KEY) || "{}")
        return saved && typeof saved === "object" ? saved : {}
    } catch {
        return {}
    }
}

function createdTime(job) {
    const time = new Date(String(job.created_at || "").replace(" ", "T")).getTime()
    return Number.isNaN(time) ? 0 : time
}

function formatAmount(value) {
    // Space-grouped like the price presets ("1 000 000"), whatever the browser locale does.
    return String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, " ")
}


const VIEW_STORAGE_KEY = "finjob-jobs-view"

function initials(name) {
    return String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?"
}

function PersonRow({ role, name, username, isYou, onOpen }) {
    return (
        <button type="button" className="jd-person" disabled={!username} onClick={() => username && onOpen(username)}>
            <span className="jd-avatar" aria-hidden="true">{initials(name)}</span>
            <span className="jd-person-text">
                <small>{role}{isYou ? " · siz" : ""}</small>
                <strong>{name}</strong>
            </span>
            {username && <span className="jd-person-go" aria-hidden="true">›</span>}
        </button>
    )
}

export default function Jobs() {
    const [savedFilters] = useState(loadSavedFilters)
    const [jobs, setJobs] = useState([])
    const [services, setServices] = useState([])
    const [search, setSearch] = useState("")
    const [serviceSearch, setServiceSearch] = useState("")
    const [selectedServices, setSelectedServices] = useState(() => Array.isArray(savedFilters.selectedServices) ? savedFilters.selectedServices.map(String) : [])
    const [favoriteJobIds, setFavoriteJobIds] = useState([])
    const [savedOnly, setSavedOnly] = useState(savedFilters.savedOnly === true)
    const [showServiceMenu, setShowServiceMenu] = useState(false)
    const [showFilters, setShowFilters] = useState(false)
    const [minPrice, setMinPrice] = useState(String(savedFilters.minPrice ?? ""))
    const [maxPrice, setMaxPrice] = useState(String(savedFilters.maxPrice ?? ""))
    const [timeFilter, setTimeFilter] = useState(TIME_LABELS[savedFilters.timeFilter] ? savedFilters.timeFilter : "all")
    const [deadlineFilter, setDeadlineFilter] = useState(DEADLINE_LABELS[savedFilters.deadlineFilter] ? savedFilters.deadlineFilter : "all")
    const [sortBy, setSortBy] = useState(SORT_OPTIONS.some((option) => option.value === savedFilters.sortBy && option.value !== "distance") ? savedFilters.sortBy : "match")
    const [locationFilter, setLocationFilter] = useState(String(savedFilters.locationFilter ?? ""))
    const [nearbyPosition, setNearbyPosition] = useState(null)
    const [nearbyRadius, setNearbyRadius] = useState("10")
    const [nearbyLoading, setNearbyLoading] = useState(false)
    const [nearbyError, setNearbyError] = useState("")
    const [ownerFilter, setOwnerFilter] = useState(OWNER_LABELS[savedFilters.ownerFilter] ? savedFilters.ownerFilter : "all")
    const [proposalFilter, setProposalFilter] = useState(PROPOSAL_LABELS[savedFilters.proposalFilter] ? savedFilters.proposalFilter : "all")
    const [photosOnly, setPhotosOnly] = useState(savedFilters.photosOnly === true)
    const [profileSkills, setProfileSkills] = useState([])
    const [notice, setNotice] = useState("")
    const [noticeType, setNoticeType] = useState("ok")
    const [loading, setLoading] = useState(true)
    const [actionJobId, setActionJobId] = useState(null)
    const token = localStorage.getItem("token") || ""
    const user = JSON.parse(localStorage.getItem("user") || "null")
    const navigate = useNavigate()
    const serviceSearchRef = useRef(null)
    const filterRef = useRef(null)

    const [reportJobId, setReportJobId] = useState(null)
    const [reportReason, setReportReason] = useState("")
    const [reportDetails, setReportDetails] = useState("")
    const [pageSize, setPageSize] = useState(12)
    const [viewMode, setViewModeState] = useState(() => {
        try {
            return localStorage.getItem(VIEW_STORAGE_KEY) === "list" ? "list" : "grid"
        } catch {
            return "grid"
        }
    })
    const setViewMode = (mode) => {
        setViewModeState(mode)
        try {
            localStorage.setItem(VIEW_STORAGE_KEY, mode)
        } catch {
            // Not saved in private mode; the choice still applies for this visit.
        }
    }
    const [currentPage, setCurrentPage] = useState(1)
    // The job the user picked (or opened from a link). Until they pick one, the first job on the page is shown.
    const [pickedJob, setPickedJob] = useState(null)
    // Details and proposals are stored with the job id they belong to, so data from a
    // previously selected job is never shown and "loading" is derived, not synced.
    const [detailsState, setDetailsState] = useState({ jobId: null, data: null })
    const [proposalState, setProposalState] = useState({ jobId: null, items: [] })
    // Bumped after every list reload so the open job's details and proposals are fetched again.
    const [refreshKey, setRefreshKey] = useState(0)
    const [proposalModalJob, setProposalModalJob] = useState(null)
    const [proposalPrice, setProposalPrice] = useState("")
    const [proposalDeadline, setProposalDeadline] = useState("")
    const [proposalMessage, setProposalMessage] = useState("")
    const [proposalActionId, setProposalActionId] = useState(null)
    const [proposalSubmitting, setProposalSubmitting] = useState(false)
    const [proposalModalExisting, setProposalModalExisting] = useState(null)

    const serviceMap = useMemo(
        () => Object.fromEntries(services.map((service) => [String(service.id), service.name])),
        [services]
    )

    // Fetches everything; state is only set after the requests finish, so it is safe to call from an effect.
    const fetchPageData = useCallback(async () => {
        try {
            const [jobResult, serviceResult, profileResult, favoriteResult] = await Promise.all([
                api("/jobs", { token }),
                api("/services", { token }),
                api("/profile", { token }),
                api("/favorites?target_type=job", { token })
            ])

            if (Array.isArray(jobResult)) setJobs(jobResult)
            if (Array.isArray(serviceResult)) setServices(serviceResult)
            if (Array.isArray(favoriteResult)) {
                setFavoriteJobIds(
                    favoriteResult
                        .filter((item) => item.target_type === "job")
                        .map((item) => Number(item.target_id))
                        .filter((id) => Number.isFinite(id))
                )
            }

            if (profileResult?.id) {
                localStorage.setItem("user", JSON.stringify(profileResult))
                const skills = Array.isArray(profileResult.skills)
                    ? profileResult.skills
                    : typeof profileResult.skills === "string"
                        ? profileResult.skills.split(",")
                        : []
                setProfileSkills(skills.map((skill) => String(skill).trim()).filter(Boolean))
            }
        } catch {
            setNoticeType("warn")
            setNotice("Ma'lumotlarni yuklashda xatolik yuz berdi.")
        } finally {
            setLoading(false)
            setRefreshKey((key) => key + 1)
        }
    }, [token])

    // Reload with the spinner (Refresh button and after actions).
    const load = async () => {
        setLoading(true)
        await fetchPageData()
    }

    useEffect(() => {
        const loadOnMount = async () => {
            await fetchPageData()
        }
        loadOnMount()
    }, [fetchPageData])

    const availableServices = useMemo(() => {
        const leafServices = services
            .filter((service) => !services.some((item) => String(item.parent_id) === String(service.id)))
            .map((service) => String(service.name).trim())
            .filter(Boolean)

        const jobServices = jobs
            .flatMap((job) => String(job.service_name || serviceMap[String(job.service_id)] || "").split(","))
            .map((name) => name.trim())
            .filter(Boolean)

        return [...new Set([...leafServices, ...jobServices])]
            .sort((a, b) => a.localeCompare(b, "uz"))
    }, [services, jobs, serviceMap])

    const matchingServices = useMemo(() => {
        const query = serviceSearch.trim().toLowerCase()
        return availableServices.filter((service) => {
            return !selectedServices.includes(service) && (!query || service.toLowerCase().includes(query))
        }).slice(0, 30)
    }, [availableServices, serviceSearch, selectedServices])

    const now = useNow(60000)
    const userId = user?.id != null ? String(user.id) : ""

    const enableNearbyFilter = () => {
        if (!navigator.geolocation) {
            setNearbyError("Brauzeringiz joylashuvni aniqlashni qo‘llab-quvvatlamaydi.")
            return
        }
        setNearbyLoading(true)
        setNearbyError("")
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setNearbyPosition({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude
                })
                setNearbyLoading(false)
            },
            (error) => {
                setNearbyLoading(false)
                setNearbyError({
                    1: "Joylashuvga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering.",
                    2: "Qurilma joylashuvni aniqlay olmadi.",
                    3: "Joylashuvni aniqlash vaqti tugadi. Qayta urinib ko‘ring."
                }[error.code] || "Joylashuvni aniqlashda xatolik yuz berdi.")
            },
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 30000 }
        )
    }

    const availableLocations = useMemo(() => {
        const seen = new Map()
        jobs.forEach((job) => {
            const location = String(job.location || "").trim()
            if (location && !seen.has(location.toLowerCase())) seen.set(location.toLowerCase(), location)
        })
        return [...seen.values()].sort((a, b) => a.localeCompare(b, "uz"))
    }, [jobs])

    const filtered = useMemo(() => {
        // Every word must appear somewhere (title, description, location or service), in any order.
        const queryWords = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
        const locationQuery = locationFilter.trim().toLowerCase()
        const min = minPrice === "" ? null : Number(minPrice)
        const max = maxPrice === "" ? null : Number(maxPrice)
        const timeLimits = { today: 1, three_days: 3, week: 7, month: 30 }

        return jobs.filter((job) => {
            const jobServices = String(job.service_name || serviceMap[String(job.service_id)] || "")
                .split(",")
                .map((name) => name.trim())
                .filter(Boolean)
            const text = `${job.title || ""} ${job.description || ""} ${job.location || ""} ${jobServices.join(" ")}`.toLowerCase()

            const price = Number(job.price)
            const priceMatches = (min === null || (!Number.isNaN(price) && price >= min)) && (max === null || (!Number.isNaN(price) && price <= max))
            const locationMatches = !locationQuery || matchesLocationQuery(job.location, locationFilter)
            const distance = nearbyPosition ? distanceKm(job, nearbyPosition) : null
            const nearbyMatches = !nearbyPosition || (distance !== null && distance <= Number(nearbyRadius))
            const days = timeLimits[timeFilter]
            const created = new Date(String(job.created_at || "").replace(" ", "T")).getTime()
            const timeMatches = !days || (!Number.isNaN(created) && created <= now && now - created <= days * 24 * 60 * 60 * 1000)
            const textMatches = queryWords.every((word) => text.includes(word))
            const serviceMatches = !selectedServices.length || selectedServices.some((service) => jobServices.includes(service))
            const savedMatches = !savedOnly || favoriteJobIds.includes(Number(job.id))
            const daysLeft = daysUntil(job.deadline)
            const deadlineMatches =
                deadlineFilter === "all" ||
                (deadlineFilter === "none" && daysLeft === null) ||
                (deadlineFilter === "three_days" && daysLeft !== null && daysLeft >= 0 && daysLeft <= 3) ||
                (deadlineFilter === "week" && daysLeft !== null && daysLeft >= 0 && daysLeft <= 7)

            const isMine = userId !== "" && String(job.user_id) === userId
            const isWorking = userId !== "" && String(job.worker_id) === userId
            const ownerMatches =
                ownerFilter === "all" ||
                (ownerFilter === "mine" && isMine) ||
                (ownerFilter === "working" && isWorking) ||
                (ownerFilter === "others" && !isMine && !isWorking)
            const proposals = Number(job.proposal_count || 0)
            const proposalMatches =
                proposalFilter === "all" ||
                (proposalFilter === "none" && proposals === 0) ||
                (proposalFilter === "few" && proposals < 5)
            const photoMatches = !photosOnly || Number(job.image_count || 0) > 0

            return textMatches && serviceMatches && priceMatches && timeMatches && locationMatches && nearbyMatches && savedMatches && deadlineMatches && ownerMatches && proposalMatches && photoMatches
        })
    }, [jobs, search, selectedServices, serviceMap, minPrice, maxPrice, timeFilter, locationFilter, nearbyPosition, nearbyRadius, savedOnly, favoriteJobIds, deadlineFilter, ownerFilter, proposalFilter, photosOnly, userId, now])

    const recommendationData = useMemo(() => {
        const normalizedSkills = profileSkills.map((skill) => skill.toLowerCase().trim()).filter(Boolean)
        const scored = filtered.map((job) => {
            const jobServices = String(job.service_name || serviceMap[String(job.service_id)] || "")
                .split(",")
                .map((name) => name.trim().toLowerCase())
                .filter(Boolean)
            const jobText = (job.title || "") + " " + (job.description || "") + " " + jobServices.join(" ")
            let score = 0
            const matchedSkills = []
            normalizedSkills.forEach((skill) => {
                if (jobServices.some((service) => service === skill)) {
                    score += 100
                    matchedSkills.push(skill)
                } else if (jobServices.some((service) => service.includes(skill) || skill.includes(service))) {
                    score += 60
                    matchedSkills.push(skill)
                } else if (jobText.toLowerCase().includes(skill)) {
                    score += 25
                    matchedSkills.push(skill)
                }
            })
            return { job, score, matchedSkills }
        })
        const newestFirst = (a, b) => createdTime(b.job) - createdTime(a.job)
        scored.sort((a, b) => b.score - a.score || newestFirst(a, b))
        const recommended = scored.filter((item) => item.score > 0).slice(0, 6)
        // Jobs without a usable price sort last in both price directions.
        const priceOf = (item) => {
            const price = Number(item.job.price)
            return item.job.price == null || Number.isNaN(price) ? null : price
        }
        const byPrice = (direction) => (a, b) => {
            const pa = priceOf(a)
            const pb = priceOf(b)
            if (pa === null || pb === null) return (pa === null) - (pb === null)
            return direction * (pa - pb) || newestFirst(a, b)
        }
        if (sortBy === "distance") {
            const rank = (item) => {
                const distance = nearbyPosition ? distanceKm(item.job, nearbyPosition) : null
                return distance === null ? Number.POSITIVE_INFINITY : distance
            }
            scored.sort((a, b) => rank(a) - rank(b) || newestFirst(a, b))
        } else if (sortBy === "deadline") {
            // Nearest upcoming deadline first; jobs without a deadline (or already expired) go last.
            const rank = (item) => {
                const days = daysUntil(item.job.deadline)
                return days === null || days < 0 ? Number.POSITIVE_INFINITY : days
            }
            scored.sort((a, b) => rank(a) - rank(b))
        } else if (sortBy === "newest") {
            scored.sort(newestFirst)
        } else if (sortBy === "oldest") {
            scored.sort((a, b) => newestFirst(b, a))
        } else if (sortBy === "price_desc") {
            scored.sort(byPrice(-1))
        } else if (sortBy === "price_asc") {
            scored.sort(byPrice(1))
        } else if (sortBy === "competition") {
            scored.sort((a, b) => Number(a.job.proposal_count || 0) - Number(b.job.proposal_count || 0) || newestFirst(a, b))
        }
        return { recommended, ranked: scored }
    }, [filtered, profileSkills, serviceMap, sortBy, nearbyPosition])

    // Remember the chosen filters between visits.
    useEffect(() => {
        try {
            localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({
                selectedServices, savedOnly, minPrice, maxPrice, timeFilter, deadlineFilter, sortBy, locationFilter, ownerFilter, proposalFilter, photosOnly
            }))
        } catch {
            // Storage can be unavailable (private mode); filters then just reset on reload.
        }
    }, [selectedServices, savedOnly, minPrice, maxPrice, timeFilter, deadlineFilter, sortBy, locationFilter, ownerFilter, proposalFilter, photosOnly])

    // Changing any filter goes back to page 1 (adjusting state during render, as React recommends).
    const filterKey = JSON.stringify([search, selectedServices, minPrice, maxPrice, timeFilter, locationFilter, nearbyPosition, nearbyRadius, savedOnly, pageSize, deadlineFilter, sortBy, ownerFilter, proposalFilter, photosOnly])
    const [pageFilterKey, setPageFilterKey] = useState(filterKey)
    if (pageFilterKey !== filterKey) {
        setPageFilterKey(filterKey)
        setCurrentPage(1)
    }

    const totalPages = Math.max(1, Math.ceil(recommendationData.ranked.length / pageSize))
    const page = Math.min(currentPage, totalPages)
    const pagedRanked = useMemo(() => {
        const start = (page - 1) * pageSize
        return recommendationData.ranked.slice(start, start + pageSize)
    }, [recommendationData.ranked, page, pageSize])

    useEffect(() => {
        if (!showServiceMenu && !showFilters) return

        const handleOutsideClick = (event) => {
            if (showServiceMenu && serviceSearchRef.current && !serviceSearchRef.current.contains(event.target)) setShowServiceMenu(false)
            if (showFilters && filterRef.current && !filterRef.current.contains(event.target)) setShowFilters(false)
        }

        document.addEventListener("mousedown", handleOutsideClick)
        document.addEventListener("touchstart", handleOutsideClick)

        return () => {
            document.removeEventListener("mousedown", handleOutsideClick)
            document.removeEventListener("touchstart", handleOutsideClick)
        }
    }, [showServiceMenu, showFilters])

    const selectJob = (job) => {
        setPickedJob(job)
        revealOnNarrowScreen(".jobs-detail-panel", 860)
    }

    // Prefer the fresh copy from the latest list; fall back to the picked object
    // (e.g. a job opened from a notification that is not in the list).
    const selectedJob = pickedJob
        ? jobs.find((job) => Number(job.id) === Number(pickedJob.id)) || pickedJob
        : pagedRanked[0]?.job || null
    const selectedJobId = selectedJob?.id ?? null
    const jobDetails = detailsState.jobId === selectedJobId ? detailsState.data : null
    const jobDetailsLoading = selectedJobId !== null && detailsState.jobId !== selectedJobId
    const activeJobDetails = jobDetails || selectedJob
    const proposals = proposalState.jobId === selectedJobId ? proposalState.items : []
    const proposalLoading = selectedJobId !== null && proposalState.jobId !== selectedJobId
    const setProposalsFor = (jobId, items) => setProposalState({ jobId, items: Array.isArray(items) ? items : [] })

    useEffect(() => {
        if (selectedJobId === null) return undefined
        let cancelled = false
        const loadSelectedJob = async () => {
            const [details, jobProposals] = await Promise.all([
                api(`/jobs/${selectedJobId}`, { token }),
                api(`/jobs/${selectedJobId}/proposals`, { token })
            ])
            if (cancelled) return
            setDetailsState({ jobId: selectedJobId, data: details?.id ? details : null })
            setProposalState({ jobId: selectedJobId, items: Array.isArray(jobProposals) ? jobProposals : [] })
        }
        loadSelectedJob()
        return () => {
            cancelled = true
        }
    }, [selectedJobId, token, refreshKey])

    // Notifications link to /jobs?job=<id>; open that job once the list has loaded.
    const [searchParams, setSearchParams] = useSearchParams()
    const requestedJobId = Number(searchParams.get("job")) || null
    useEffect(() => {
        if (!requestedJobId || loading) return
        let cancelled = false
        const openRequestedJob = async () => {
            const listed = jobs.find((job) => Number(job.id) === requestedJobId)
            const job = listed || await api(`/jobs/${requestedJobId}`, { token })
            if (cancelled) return
            if (job?.id) {
                setPickedJob(job)
                revealOnNarrowScreen(".jobs-detail-panel", 860)
            } else {
                setNoticeType("warn")
                setNotice("Bu ish endi mavjud emas yoki uni ko‘rishga ruxsatingiz yo‘q.")
            }
            setSearchParams((params) => {
                params.delete("job")
                return params
            }, { replace: true })
        }
        openRequestedJob()
        return () => {
            cancelled = true
        }
    }, [requestedJobId, loading, jobs, token, setSearchParams])

    const addServiceFilter = (service) => {
        setSelectedServices([...selectedServices, service])
        setServiceSearch("")
        setShowServiceMenu(true)
    }

    const removeServiceFilter = (service) => {
        setSelectedServices(selectedServices.filter((item) => item !== service))
    }

    const clearAllFilters = () => {
        setSelectedServices([])
        setServiceSearch("")
        setMinPrice("")
        setMaxPrice("")
        setTimeFilter("all")
        setDeadlineFilter("all")
        setSortBy("match")
        setLocationFilter("")
        setSavedOnly(false)
        setOwnerFilter("all")
        setProposalFilter("all")
        setPhotosOnly(false)
        setShowServiceMenu(false)
        setShowFilters(false)
    }

    const setPriceRange = (min, max) => {
        setMinPrice(min)
        setMaxPrice(max)
    }

    const clearServiceFilters = () => {
        setSelectedServices([])
        setServiceSearch("")
        setShowServiceMenu(false)
    }

    // One removable chip per active filter (sorting is not a filter, so it is not listed).
    const activeFilters = [
        ...selectedServices.map((service) => ({ key: `service-${service}`, label: service, clear: () => removeServiceFilter(service) })),
        (minPrice !== "" || maxPrice !== "") && {
            key: "price",
            label: minPrice !== "" && maxPrice !== ""
                ? `${formatAmount(minPrice)} – ${formatAmount(maxPrice)}`
                : minPrice !== "" ? `${formatAmount(minPrice)} dan` : `${formatAmount(maxPrice)} gacha`,
            clear: () => setPriceRange("", "")
        },
        locationFilter.trim() && { key: "location", label: `📍 ${locationFilter.trim()}`, clear: () => setLocationFilter("") },
        timeFilter !== "all" && { key: "time", label: TIME_LABELS[timeFilter], clear: () => setTimeFilter("all") },
        deadlineFilter !== "all" && { key: "deadline", label: DEADLINE_LABELS[deadlineFilter], clear: () => setDeadlineFilter("all") },
        ownerFilter !== "all" && { key: "owner", label: OWNER_LABELS[ownerFilter], clear: () => setOwnerFilter("all") },
        proposalFilter !== "all" && { key: "proposals", label: PROPOSAL_LABELS[proposalFilter], clear: () => setProposalFilter("all") },
        photosOnly && { key: "photos", label: "Rasmli", clear: () => setPhotosOnly(false) },
        savedOnly && { key: "saved", label: "★ Saqlanganlar", clear: () => setSavedOnly(false) }
    ].filter(Boolean)

    const activeFilterCount = activeFilters.length

    const hasSearchOrFilters = Boolean(search.trim() || serviceSearch.trim() || activeFilterCount || sortBy !== "match")

    // Always-visible one-click toggles for the most common filters.
    const quickFilters = [
        { key: "saved", label: "★ Saqlanganlar", active: savedOnly, toggle: () => setSavedOnly(!savedOnly) },
        { key: "today", label: "Bugun qo‘shilgan", active: timeFilter === "today", toggle: () => setTimeFilter(timeFilter === "today" ? "all" : "today") },
        { key: "urgent", label: "3 kunda tugaydi", active: deadlineFilter === "three_days", toggle: () => setDeadlineFilter(deadlineFilter === "three_days" ? "all" : "three_days") },
        { key: "noproposals", label: "Taklifsiz", active: proposalFilter === "none", toggle: () => setProposalFilter(proposalFilter === "none" ? "all" : "none") },
        { key: "photos", label: "Rasmli", active: photosOnly, toggle: () => setPhotosOnly(!photosOnly) },
        { key: "mine", label: "Mening e’lonlarim", active: ownerFilter === "mine", toggle: () => setOwnerFilter(ownerFilter === "mine" ? "all" : "mine") }
    ]
    
    const toggleFavoriteJob = async (jobId) => {
        const id = Number(jobId)
        if (!Number.isFinite(id)) return
        const isFavorite = favoriteJobIds.includes(id)
        const result = await api("/favorites", {
            method: isFavorite ? "DELETE" : "POST",
            token,
            body: { target_type: "job", target_id: id }
        })
        if (!result?.ok) {
            setNoticeType("warn")
            setNotice(result?.msg || "Saqlanganlar yangilanmadi.")
            return
        }
        setFavoriteJobIds((current) => isFavorite ? current.filter((item) => item !== id) : [...current, id])
    }

    // Ish beruvchi uchun ishni tugatish so'rovi
    const finishJobSeeker = async (job) => {
        if (actionJobId) return
        setActionJobId(job.id)
        try {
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
            await load()
        } finally {
            setActionJobId(null)
        }
    }

    const finishJobWorker = async (jobId) => {
        if (actionJobId) return
        setActionJobId(jobId)
        try {
            const result = await api("/finish_job", {
                method: "POST",
                body: { job_id: jobId },
                token
            })
            const waiting = result?.msg === "waiting"
            const finished = result?.msg === "ok"
            setNoticeType((waiting || finished) ? "ok" : "warn")
            setNotice(
                finished
                    ? "Ish yakunlandi. To‘lov bajaruvchiga o‘tkazildi."
                    : waiting
                        ? "Siz ishni yakunladingiz. Ikkinchi tomonning ham «Yakunlash» tugmasini bosishini kuting."
                        : "Ishni yakunlashda xatolik yuz berdi."
            )
            await load()
        } finally {
            setActionJobId(null)
        }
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

        try {
            const result = await api("/report", {
                method: "POST",
                body: {
                    job_id: job.id,
                    reported_user_id: Number(reportedUserId),
                    reason: reportReason,
                    details: reportDetails.trim()
                },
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
        } catch {
            setNoticeType("warn")
            setNotice("Shikoyat yuborishda xatolik yuz berdi.")
        }
    }


    const openProposalModal = async (job) => {
        if (!job?.id || String(job.user_id) === String(user?.id) || job.worker_id != null || String(job.status).toLowerCase() !== "active") return
        setProposalModalJob(job)
        setProposalModalExisting(null)
        setProposalPrice(String(job.price ?? ""))
        setProposalDeadline("")
        setProposalMessage("")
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

        const existingProposal = proposalModalExisting

        setProposalSubmitting(true)
        try {
            const result = existingProposal
                ? await api(`/proposals/${existingProposal.id}`, {
                    method: "PATCH",
                    token,
                    body: {
                        action: "edit",
                        price,
                        deadline: proposalDeadline.trim(),
                        message: proposalMessage.trim()
                    }
                })
                : await api(`/jobs/${proposalModalJob.id}/proposals`, {
                    method: "POST",
                    token,
                    body: {
                        price,
                        deadline: proposalDeadline.trim(),
                        message: proposalMessage.trim()
                    }
                })

            if (result?.ok) {
                setNoticeType("ok")
                setNotice(existingProposal ? "Taklif yangilandi." : "Taklif muvaffaqiyatli yuborildi.")
                const jobId = proposalModalJob.id
                setProposalModalJob(null)
                setProposalModalExisting(null)
                const refreshed = await api(`/jobs/${jobId}/proposals`, { token })
                setProposalsFor(jobId, refreshed)
                await load()
            } else {
                setNoticeType("warn")
                setNotice(result?.msg || "Taklif yuborilmadi.")
            }
        } finally {
            setProposalSubmitting(false)
        }
    }

    const updateProposal = async (proposal, action) => {
        if (proposalActionId) return
        setProposalActionId(proposal.id)
        const result = await api(`/proposals/${proposal.id}`, {
            method: "PATCH",
            token,
            body: { action }
        })
        setProposalActionId(null)

        if (result?.ok) {
            setNoticeType("ok")
            setNotice(result?.msg || "Taklif yangilandi.")
            const refreshed = await api(`/jobs/${proposal.job_id}/proposals`, { token })
            setProposalsFor(proposal.job_id, refreshed)
            await load()
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || "Taklifni yangilab bo‘lmadi.")
        }
    }

    const withdrawProposal = async (proposal) => {
        if (proposalActionId) return
        setProposalActionId(proposal.id)
        const result = await api(`/proposals/${proposal.id}`, {
            method: "DELETE",
            token
        })
        setProposalActionId(null)

        if (result?.ok) {
            setNoticeType("ok")
            setNotice(result?.msg || "Taklif bekor qilindi.")
            const refreshed = await api(`/jobs/${proposal.job_id}/proposals`, { token })
            setProposalsFor(proposal.job_id, refreshed)
            await load()
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || "Taklifni bekor qilib bo‘lmadi.")
        }
    }

    const detailStatus = String(activeJobDetails?.status || "").trim().toLowerCase()
    const detailIsMyJob = String(activeJobDetails?.user_id) === String(user?.id)
    const detailIsWorker = String(activeJobDetails?.worker_id) === String(user?.id)
    const detailIsParticipant = detailIsMyJob || detailIsWorker
    const detailCanPropose = detailStatus === "active" && !detailIsMyJob && activeJobDetails?.worker_id == null
    const myProposal = proposals.find((item) => String(item.job_id) === String(activeJobDetails?.id) && String(item.worker_id) === String(user?.id) && item.status === "pending")
    const detailCanFinish = detailStatus === "accepted" && ((detailIsMyJob && !activeJobDetails?.owner_finished) || (detailIsWorker && !activeJobDetails?.worker_finished))
    const detailCanReport = detailIsParticipant && activeJobDetails?.worker_id != null && ["accepted", "pending_finish"].includes(detailStatus)
    const detailStatusLabel = statusLabel(detailStatus)
    const proposalBadges = proposalHighlights(proposals)
    const similar = similarJobs(activeJobDetails, jobs, serviceMap)

    const canProposeOn = (job) => String(job.status || "").toLowerCase() === "active" && String(job.user_id) !== userId && job.worker_id == null

    const shareJob = async (job) => {
        const url = `${window.location.origin}/jobs?job=${job.id}`
        if (navigator.share) {
            try {
                await navigator.share({ title: job.title, text: `${job.title} — FinJob`, url })
            } catch {
                // The user closed the share sheet.
            }
            return
        }
        try {
            await navigator.clipboard.writeText(url)
            setNoticeType("ok")
            setNotice("Havola nusxalandi. Uni istalgan joyga joylashtirishingiz mumkin.")
        } catch {
            setNoticeType("warn")
            setNotice(`Havolani qo‘lda nusxalang: ${url}`)
        }
    }

    return (
        <AppLayout
            title="Ishlar"
            subtitle="Tizimdagi ishlarni qidiring, tanlang va to‘liq ma’lumotlarini ko‘ring."
        >
            <div className="card jobs-controls-card" style={{ marginBottom: 18 }}>
                <div className="section-toolbar jobs-toolbar-wrap" style={{ marginBottom: 0 }}>
                    <div className="actions jobs-toolbar">
                        <input className="input jobs-search-input" type="search" placeholder="Ish, tavsif yoki manzil bo‘yicha qidirish..." aria-label="Ishlarni qidirish" value={search} onChange={(e) => setSearch(e.target.value)} />
                        <div className="jobs-service-search" ref={serviceSearchRef}>
                            <div className="jobs-service-input-wrap">
                                <input className="input" placeholder="Soha bo‘yicha qidirish..." value={serviceSearch} onFocus={() => setShowServiceMenu(true)} onChange={(e) => { setServiceSearch(e.target.value); setShowServiceMenu(true) }} />
                                {selectedServices.length > 0 && <span className="jobs-service-count">{selectedServices.length}</span>}
                            </div>
                            {showServiceMenu && (
                                <div className="jobs-service-menu">
                                    {selectedServices.length > 0 && (
                                        <div className="jobs-selected-services">
                                            {selectedServices.map((service) => (
                                                <button type="button" className="jobs-selected-chip" key={service} onClick={() => removeServiceFilter(service)}>{service} ×</button>
                                            ))}
                                            <button type="button" className="jobs-clear-services" onClick={clearServiceFilters}>Tozalash</button>
                                        </div>
                                    )}
                                    <div className="jobs-service-results">
                                        {matchingServices.map((service) => (
                                            <button type="button" className="jobs-service-option" key={service} onClick={() => addServiceFilter(service)}>
                                                <span>{service}</span><span>+</span>
                                            </button>
                                        ))}
                                        {!matchingServices.length && <div className="jobs-service-empty">Mos soha topilmadi.</div>}
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="jobs-filter-wrap" ref={filterRef}>
                            <button className="btn btn-secondary jobs-filter-button" type="button" onClick={() => setShowFilters((value) => !value)}>
                                <span>Filtrlash</span>{activeFilterCount > 0 && <b>{activeFilterCount}</b>}
                            </button>
                            {showFilters && (
                                <div className="jobs-filter-panel">
                                    <div className="jobs-filter-title">Ishlarni filtrlash</div>
                                    <div className="jobs-filter-section">
                                        <span className="jobs-filter-label">Narx oralig‘i</span>
                                        <div className="jobs-price-presets">
                                            {PRICE_PRESETS.map((preset) => {
                                                const active = minPrice === preset.min && maxPrice === preset.max
                                                return (
                                                    <button
                                                        type="button"
                                                        key={preset.label}
                                                        className={`jobs-preset ${active ? "active" : ""}`}
                                                        aria-pressed={active}
                                                        onClick={() => active ? setPriceRange("", "") : setPriceRange(preset.min, preset.max)}
                                                    >
                                                        {preset.label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                    <div className="jobs-filter-grid">
                                        <label><span>Minimal narx</span><input className="input" type="number" min="0" placeholder="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} /></label>
                                        <label><span>Maksimal narx</span><input className="input" type="number" min="0" placeholder="Cheklovsiz" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} /></label>
                                        <div style={{ gridColumn: "1 / -1" }}>
                                            <label htmlFor="jobs-location-filter">Joylashuv</label>
                                            <LocationInput
                                                id="jobs-location-filter"
                                                className="input"
                                                placeholder="Shahar, tuman yoki viloyat"
                                                value={locationFilter}
                                                suggestions={availableLocations}
                                                onChange={setLocationFilter}
                                            />
                                        </div>
                                        <div className="fj-nearby-filter" style={{ gridColumn: "1 / -1" }}>
                                            <div className="fj-nearby-filter-head">
                                                <div>
                                                    <strong>Yaqin atrofdagi ishlar</strong>
                                                    <small>Joylashuvga ruxsat berib, masofaga qarab saralang</small>
                                                </div>
                                                {nearbyPosition ? (
                                                    <button type="button" className="fj-nearby-clear" onClick={() => {
                                                        setNearbyPosition(null)
                                                        if (sortBy === "distance") setSortBy("match")
                                                        setNearbyError("")
                                                    }}>O‘chirish</button>
                                                ) : (
                                                    <button type="button" className="fj-nearby-enable" onClick={enableNearbyFilter} disabled={nearbyLoading}>
                                                        {nearbyLoading ? "Aniqlanmoqda…" : "Joylashuvimdan foydalanish"}
                                                    </button>
                                                )}
                                            </div>
                                            {nearbyPosition && (
                                                <label className="fj-nearby-radius">
                                                    <span>Masofa</span>
                                                    <select className="input" value={nearbyRadius} onChange={(event) => setNearbyRadius(event.target.value)}>
                                                        <option value="5">5 km ichida</option>
                                                        <option value="10">10 km ichida</option>
                                                        <option value="25">25 km ichida</option>
                                                        <option value="50">50 km ichida</option>
                                                        <option value="100">100 km ichida</option>
                                                    </select>
                                                </label>
                                            )}
                                            <small className="fj-nearby-note">Masofa faqat xarita yoki GPS koordinatalari saqlangan e’lonlarda hisoblanadi. Joylashuvingiz serverga yuborilmaydi.</small>
                                            {nearbyError && <small className="fj-nearby-error" role="alert">{nearbyError}</small>}
                                        </div>
                                        <label>
                                            <span>E’lon egasi</span>
                                            <select className="input" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
                                                <option value="all">Barchasi</option>
                                                <option value="others">Boshqalarning e’lonlari</option>
                                                <option value="mine">Mening e’lonlarim</option>
                                                <option value="working">Men bajarayotganlar</option>
                                            </select>
                                        </label>
                                        <label>
                                            <span>Takliflar soni</span>
                                            <select className="input" value={proposalFilter} onChange={(e) => setProposalFilter(e.target.value)}>
                                                <option value="all">Farqi yo‘q</option>
                                                <option value="none">Hali taklif yo‘q</option>
                                                <option value="few">5 tadan kam</option>
                                            </select>
                                        </label>
                                        <label>
                                            <span>Vaqt</span>
                                            <select className="input" value={timeFilter} onChange={(e) => setTimeFilter(e.target.value)}>
                                                <option value="all">Barchasi</option>
                                                <option value="today">Bugun</option>
                                                <option value="three_days">Oxirgi 3 kun</option>
                                                <option value="week">Oxirgi hafta</option>
                                                <option value="month">Oxirgi oy</option>
                                            </select>
                                        </label>
                                        <label>
                                            <span>Muddat</span>
                                            <select className="input" value={deadlineFilter} onChange={(e) => setDeadlineFilter(e.target.value)}>
                                                <option value="all">Barchasi</option>
                                                <option value="three_days">3 kun ichida tugaydi</option>
                                                <option value="week">7 kun ichida tugaydi</option>
                                                <option value="none">Muddatsiz</option>
                                            </select>
                                        </label>
                                        <label className="jobs-filter-check">
                                            <input type="checkbox" checked={photosOnly} onChange={(e) => setPhotosOnly(e.target.checked)} />
                                            <span>Faqat rasmli e’lonlar</span>
                                        </label>
                                        <label className="jobs-filter-check">
                                            <input type="checkbox" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} />
                                            <span>Faqat ★ saqlanganlar</span>
                                        </label>
                                    </div>
                                    <div className="jobs-filter-actions">
                                        <button className="btn btn-secondary" type="button" onClick={clearAllFilters}>Tozalash</button>
                                        <button className="btn btn-primary" type="button" onClick={() => setShowFilters(false)}>{filtered.length} ta ishni ko‘rsatish</button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="btn btn-secondary" onClick={load} disabled={loading}>{loading ? "Yangilanmoqda..." : "Yangilash"}</button>
                        <button className="btn btn-primary" onClick={() => navigate("/create")}>Ish yaratish</button>
                    </div>
                </div>
                <div className="jobs-quick-filters" role="group" aria-label="Tezkor filtrlar">
                    {quickFilters.map((item) => (
                        <button
                            type="button"
                            key={item.key}
                            className={`jobs-quick-chip ${item.active ? "active" : ""}`}
                            aria-pressed={item.active}
                            onClick={item.toggle}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
                <div className="jobs-filter-note">
                    <span><strong>{filtered.length}</strong> / {jobs.length} ta ish</span>
                    {activeFilters.map((item) => (
                        <button type="button" key={item.key} className="jobs-active-chip" onClick={item.clear} aria-label={`${item.label} filtrini olib tashlash`}>
                            {item.label} <span aria-hidden="true">×</span>
                        </button>
                    ))}
                    {hasSearchOrFilters && <button type="button" className="jobs-clear-inline" onClick={() => { clearAllFilters(); setSearch("") }}>Hammasini tozalash</button>}
                    <label className="jobs-sort">
                        <span>Saralash:</span>
                        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                            {SORT_OPTIONS.filter((option) => option.value !== "distance" || Boolean(nearbyPosition)).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </label>
                </div>
                {notice && <div className={`notice ${noticeType === "ok" ? "ok" : "warn"}`} style={{ marginTop: 14 }}>{notice}</div>}
            </div>

            <div className="jobs-workspace">
                <section style={{ minWidth: 0 }}>
                    {loading ? (
                        <div className="jobs-loading-grid">
                            {Array.from({ length: 6 }).map((_, index) => (
                                <div className="card job-card jobs-skeleton-card" key={index}>
                                    <div className="skeleton skeleton-line skeleton-title" />
                                    <div className="skeleton skeleton-line" />
                                    <div className="skeleton skeleton-line short" />
                                    <div className="skeleton-row">
                                        <div className="skeleton skeleton-chip" />
                                        <div className="skeleton skeleton-chip" />
                                        <div className="skeleton skeleton-chip" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <>
                            {recommendationData.recommended.length > 0 && !hasSearchOrFilters && (
                                <section className="jobs-for-you">
                                    <div className="jobs-section-head">
                                        <div>
                                            <span className="jobs-kicker">Siz uchun</span>
                                            <h2>Profilingizga mos ishlar</h2>
                                        </div>
                                        <span className="jobs-count-pill">{recommendationData.recommended.length} ta</span>
                                    </div>
                                    <div className="jc-strip">
                                        {recommendationData.recommended.map(({ job, matchedSkills }) => (
                                            <JobCard
                                                key={job.id}
                                                job={job}
                                                serviceMap={serviceMap}
                                                selected={selectedJob?.id === job.id}
                                                saved={favoriteJobIds.includes(Number(job.id))}
                                                isMine={String(job.user_id) === userId}
                                                canPropose={canProposeOn(job)}
                                                matchedSkills={matchedSkills}
                                                nearbyDistance={nearbyPosition ? distanceKm(job, nearbyPosition) : null}
                                                onSelect={selectJob}
                                                onToggleSave={toggleFavoriteJob}
                                                onPropose={openProposalModal}
                                            />
                                        ))}
                                    </div>
                                </section>
                            )}

                            <section className="jobs-results">
                                <div className="jobs-section-head">
                                    <div>
                                        <h2>Barcha ishlar</h2>
                                        <p>{filtered.length} ta e’lon{hasSearchOrFilters ? " filtrlaringizga mos" : ""}</p>
                                    </div>
                                    <div className="jobs-view-toggle" role="group" aria-label="Ko‘rinish">
                                        <button type="button" className={viewMode === "grid" ? "active" : ""} aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")} title="Katak ko‘rinish">
                                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z" fill="currentColor" /></svg>
                                            <span>Katak</span>
                                        </button>
                                        <button type="button" className={viewMode === "list" ? "active" : ""} aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")} title="Ro‘yxat ko‘rinish">
                                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 2h14v3H1zM1 6.5h14v3H1zM1 11h14v3H1z" fill="currentColor" /></svg>
                                            <span>Ro‘yxat</span>
                                        </button>
                                    </div>
                                </div>
                                <div className={`jc-grid ${viewMode}`}>
                                    {pagedRanked.map(({ job }) => (
                                        <JobCard
                                            key={job.id}
                                            job={job}
                                            serviceMap={serviceMap}
                                            layout={viewMode}
                                            selected={selectedJob?.id === job.id}
                                            saved={favoriteJobIds.includes(Number(job.id))}
                                            isMine={String(job.user_id) === userId}
                                            canPropose={canProposeOn(job)}
                                            nearbyDistance={nearbyPosition ? distanceKm(job, nearbyPosition) : null}
                                            onSelect={selectJob}
                                            onToggleSave={toggleFavoriteJob}
                                            onPropose={openProposalModal}
                                        />
                                    ))}
                                </div>
                                {!pagedRanked.length && (
                                    <div className="jobs-empty">
                                        <span className="jobs-empty-icon" aria-hidden="true">🔎</span>
                                        <strong>{hasSearchOrFilters ? "Mezonlaringiz bo‘yicha ish topilmadi" : "Hozircha faol ishlar yo‘q"}</strong>
                                        <span>{hasSearchOrFilters ? "Qidiruv yoki filtrlarni o‘zgartirib ko‘ring." : "Birinchi bo‘lib e’lon joylang — mutaxassislar takliflarini yuborishadi."}</span>
                                        {hasSearchOrFilters
                                            ? <button className="btn btn-secondary" type="button" onClick={() => { clearAllFilters(); setSearch("") }}>Filtrlarni tozalash</button>
                                            : <button className="btn btn-primary" type="button" onClick={() => navigate("/create")}>Ish e’lon qilish</button>}
                                    </div>
                                )}
                                {filtered.length > 0 && (
                                    <div className="jobs-pagination">
                                        <div className="jobs-page-size">
                                            <span>Bir sahifada</span>
                                            <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                                                <option value="6">6 ta</option>
                                                <option value="12">12 ta</option>
                                                <option value="24">24 ta</option>
                                                <option value="48">48 ta</option>
                                            </select>
                                        </div>
                                        <div className="jobs-page-summary">{page} / {totalPages} sahifa</div>
                                        <div className="jobs-page-controls">
                                            <button className="btn btn-secondary" disabled={page === 1} onClick={() => setCurrentPage(Math.max(1, page - 1))} aria-label="Oldingi sahifa">‹</button>
                                            <input className="input jobs-page-number" type="number" min="1" max={totalPages} value={page} aria-label="Sahifa raqami" onChange={(e) => { const next = Number(e.target.value); if (Number.isFinite(next)) setCurrentPage(Math.min(totalPages, Math.max(1, next))) }} />
                                            <span className="jobs-page-total">/ {totalPages}</span>
                                            <button className="btn btn-secondary" disabled={page === totalPages} onClick={() => setCurrentPage(Math.min(totalPages, page + 1))} aria-label="Keyingi sahifa">›</button>
                                        </div>
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </section>

                <aside className="card jobs-detail-panel jd" aria-label="Ish tafsilotlari">
                    {!activeJobDetails ? (
                        <div className="jd-empty">
                            <span className="jobs-empty-icon" aria-hidden="true">📋</span>
                            <strong>Ishni tanlang</strong>
                            <span>Ro‘yxatdan ish ustiga bosing — tafsilotlar, takliflar va amallar shu yerda chiqadi.</span>
                        </div>
                    ) : (
                        <>
                            <div className="jd-scroll">
                                <header className="jd-head">
                                    {jobServices(activeJobDetails, serviceMap).length > 0 && (
                                        <div className="jc-tags">
                                            {jobServices(activeJobDetails, serviceMap).map((name) => <span key={name}>{name}</span>)}
                                        </div>
                                    )}
                                    <h2 className="jd-title">{activeJobDetails.title}</h2>
                                    <div className="jd-price-row">
                                        <strong className="jd-price">{formatMoney(activeJobDetails.price, activeJobDetails.currency)}</strong>
                                        <span className={`jd-status status-${detailStatus}`}>{detailStatusLabel}</span>
                                        <DeadlineChip deadline={activeJobDetails.deadline} />
                                        <EditedChip editedAt={activeJobDetails.edited_at} />
                                    </div>
                                    <div className="jd-meta">
                                        {activeJobDetails.location && <span>📍 {activeJobDetails.location}</span>}
                                        <span title={activeJobDetails.created_at || ""}>🕒 {formatTimeAgo(activeJobDetails.created_at)}</span>
                                        {detailStatus === "active" && <span>💬 {Number(activeJobDetails.proposal_count ?? proposals.filter((item) => item.status === "pending").length) || 0} ta taklif</span>}
                                    </div>
                                    <div className="jd-tools">
                                        <button
                                            type="button"
                                            className={`jd-tool ${favoriteJobIds.includes(Number(activeJobDetails.id)) ? "active" : ""}`}
                                            onClick={() => toggleFavoriteJob(activeJobDetails.id)}
                                            aria-pressed={favoriteJobIds.includes(Number(activeJobDetails.id))}
                                        >
                                            {favoriteJobIds.includes(Number(activeJobDetails.id)) ? "★ Saqlangan" : "☆ Saqlash"}
                                        </button>
                                        <button type="button" className="jd-tool" onClick={() => shareJob(activeJobDetails)}>
                                            {typeof navigator !== "undefined" && navigator.share ? "↗ Ulashish" : "🔗 Havolani nusxalash"}
                                        </button>
                                    </div>
                                </header>

                                {jobDetailsLoading && <div className="jd-loading-bar" aria-hidden="true" />}

                                {activeJobDetails.images?.length > 0 && (
                                    <div className="jd-section">
                                        <JobImageGallery images={activeJobDetails.images} />
                                    </div>
                                )}

                                <section className="jd-section">
                                    <h3>Tavsif</h3>
                                    <p className="jd-desc">{activeJobDetails.description || "Tavsif kiritilmagan."}</p>
                                </section>

                                <section className="jd-section">
                                    <h3>Ishtirokchilar</h3>
                                    <div className="jd-people">
                                        <PersonRow
                                            role="Buyurtmachi"
                                            name={personName(activeJobDetails.creator_first, activeJobDetails.creator_last, activeJobDetails.creator_username)}
                                            username={activeJobDetails.creator_username}
                                            isYou={detailIsMyJob}
                                            onOpen={(username) => navigate(`/profiles/${username}`)}
                                        />
                                        {activeJobDetails.worker_id ? (
                                            <PersonRow
                                                role="Bajaruvchi"
                                                name={personName(activeJobDetails.worker_first, activeJobDetails.worker_last, activeJobDetails.worker_username)}
                                                username={activeJobDetails.worker_username}
                                                isYou={detailIsWorker}
                                                onOpen={(username) => navigate(`/profiles/${username}`)}
                                            />
                                        ) : (
                                            <div className="jd-person pending">
                                                <span className="jd-avatar" aria-hidden="true">?</span>
                                                <span className="jd-person-text"><small>Bajaruvchi</small><strong>Hali tanlanmagan</strong></span>
                                            </div>
                                        )}
                                    </div>
                                    {detailStatus === "accepted" && (
                                        <div className="jd-progress">
                                            <span className={activeJobDetails.owner_finished ? "done" : ""}>{activeJobDetails.owner_finished ? "✓" : "○"} Buyurtmachi yakunladi</span>
                                            <span className={activeJobDetails.worker_finished ? "done" : ""}>{activeJobDetails.worker_finished ? "✓" : "○"} Bajaruvchi yakunladi</span>
                                        </div>
                                    )}
                                </section>

                                <section className="jd-section">
                                    <h3>Ma’lumotlar</h3>
                                    <dl className="jd-facts">
                                        <div><dt>E’lon qilingan</dt><dd>{formatDate(activeJobDetails.created_at)}</dd></div>
                                        <div><dt>Muddat</dt><dd>{activeJobDetails.deadline ? formatDate(activeJobDetails.deadline) : "Belgilanmagan"}</dd></div>
                                        {activeJobDetails.edited_at && <div><dt>Tahrirlangan</dt><dd>{formatDate(activeJobDetails.edited_at)}</dd></div>}
                                        <div><dt>E’lon raqami</dt><dd>#{activeJobDetails.id}</dd></div>
                                    </dl>
                                </section>

                                {detailStatus === "active" && (detailIsMyJob || myProposal) && (
                                    <section className="jd-section">
                                        <h3>Takliflar {proposals.length > 0 && <span className="jobs-count-pill">{proposals.length}</span>}</h3>
                                        {proposalLoading ? (
                                            <div className="jd-muted">Takliflar yuklanmoqda...</div>
                                        ) : !proposals.length ? (
                                            <div className="jd-muted">Hali taklif yo‘q. Mutaxassislar o‘z narxi va muddatini yuborishi bilan shu yerda ko‘rinadi.</div>
                                        ) : (
                                            <div className="jd-proposals">
                                                {proposals.map((proposal) => (
                                                    <div key={proposal.id} className={`jd-proposal status-${proposal.status}`}>
                                                        <div className="jd-proposal-head">
                                                            <span className="jd-avatar" aria-hidden="true">{initials(personName(proposal.first_name, proposal.last_name, proposal.username))}</span>
                                                            <span className="jd-person-text">
                                                                <strong>{personName(proposal.first_name, proposal.last_name, proposal.username)}</strong>
                                                                <small>@{proposal.username} · {Number(proposal.average_rating || 0).toFixed(1)} ★</small>
                                                            </span>
                                                            <strong className="jd-proposal-price">{formatMoney(proposal.price)}</strong>
                                                        </div>
                                                        <div className="jd-proposal-tags">
                                                            {proposalBadges.cheapestId === proposal.id && <span className="jd-flag cheap">Eng arzon</span>}
                                                            {proposalBadges.topRatedId === proposal.id && <span className="jd-flag rated">Eng yuqori reyting</span>}
                                                            <span>⏳ {proposal.deadline ? formatDate(proposal.deadline) : "—"}</span>
                                                            {proposal.status !== "pending" && <span>{({ accepted: "Qabul qilindi", rejected: "Rad etildi", withdrawn: "Bekor qilindi" })[proposal.status] || proposal.status}</span>}
                                                        </div>
                                                        {proposal.message && <p className="jd-proposal-msg">{proposal.message}</p>}
                                                        {detailIsMyJob && proposal.status === "pending" && (
                                                            <div className="jd-proposal-actions">
                                                                <button className="btn btn-primary" disabled={proposalActionId === proposal.id} onClick={() => updateProposal(proposal, "accept")}>
                                                                    {proposalActionId === proposal.id ? "Saqlanmoqda..." : "Qabul qilish"}
                                                                </button>
                                                                <button className="btn btn-secondary" disabled={proposalActionId === proposal.id} onClick={() => updateProposal(proposal, "reject")}>Rad etish</button>
                                                                <button className="btn btn-secondary" onClick={() => proposal.username && navigate(`/profiles/${proposal.username}`)}>Profil</button>
                                                            </div>
                                                        )}
                                                        {!detailIsMyJob && String(proposal.worker_id) === userId && proposal.status === "pending" && (
                                                            <div className="jd-proposal-actions">
                                                                <button className="btn btn-secondary" disabled={proposalActionId === proposal.id} onClick={() => withdrawProposal(proposal)}>Taklifni bekor qilish</button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                )}

                                {reportJobId === activeJobDetails.id && detailCanReport && (
                                    <section className="jd-section report-panel">
                                        <h3>{detailIsMyJob ? "Bajaruvchi haqida shikoyat" : "Ish egasi haqida shikoyat"}</h3>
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
                                            <button type="button" className="btn btn-danger" disabled={!reportReason} onClick={() => submitReport(activeJobDetails)}>Yuborish</button>
                                            <button type="button" className="btn btn-secondary" onClick={() => setReportJobId(null)}>Bekor qilish</button>
                                        </div>
                                    </section>
                                )}

                                {similar.length > 0 && (
                                    <section className="jd-section">
                                        <h3>O‘xshash ishlar</h3>
                                        <div className="jd-similar">
                                            {similar.map((job) => (
                                                <button type="button" key={job.id} className="jd-similar-item" onClick={() => selectJob(job)}>
                                                    <span className="jd-similar-title">{job.title}</span>
                                                    <span className="jd-similar-meta">{formatMoney(job.price, job.currency)}{job.location ? ` · ${job.location}` : ""}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </section>
                                )}
                            </div>

                            <div className="jd-actions">
                                {detailCanPropose && <button className="btn btn-primary" onClick={() => openProposalModal(activeJobDetails)}>{myProposal?.status === "pending" ? "Taklifni tahrirlash" : "Taklif yuborish"}</button>}
                                {detailIsMyJob && detailStatus === "payment_pending" && <button className="btn btn-primary" onClick={() => navigate(`/payments/job/${activeJobDetails.id}`)}>To‘lovni amalga oshirish</button>}
                                {detailCanFinish && detailIsParticipant && <button className="btn btn-success" disabled={actionJobId === activeJobDetails.id} onClick={() => detailIsWorker ? finishJobWorker(activeJobDetails.id) : finishJobSeeker(activeJobDetails)}>{actionJobId === activeJobDetails.id ? "Yakunlanmoqda..." : "Yakunlash"}</button>}
                                {detailIsParticipant && <button className="btn btn-secondary" onClick={() => navigate(`/chat/${activeJobDetails.id}`, { state: { job: activeJobDetails } })}>💬 Suhbat</button>}
                                {detailIsParticipant && detailStatus === "finished" && <button className="btn btn-secondary" onClick={() => navigate(`/rating/${activeJobDetails.id}`, { state: { job: activeJobDetails } })}>★ Baho berish</button>}
                                {detailIsMyJob && detailStatus === "active" && <button className="btn btn-secondary" onClick={() => navigate(`/jobs/${activeJobDetails.id}/edit`)}>✎ Tahrirlash</button>}
                                {detailIsMyJob && detailCanFinish && <button className="btn btn-warn" onClick={() => cancelWorker(activeJobDetails)}>Ishchini almashtirish</button>}
                                {detailCanReport && <button className="btn btn-secondary" onClick={() => setReportJobId(reportJobId === activeJobDetails.id ? null : activeJobDetails.id)}>⚑ Shikoyat</button>}
                                {detailIsWorker && detailStatus === "payment_pending" && <span className="jd-note">Ish egasining to‘lovi kutilmoqda</span>}
                                {detailIsParticipant && detailStatus === "accepted" && (activeJobDetails.owner_finished || activeJobDetails.worker_finished) && <span className="jd-note">Ikkinchi tomonning yakunlashi kutilmoqda</span>}
                            </div>
                        </>
                    )}
                </aside>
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
                                <p className="muted">{proposalModalExisting ? "Taklifingizdagi narx, muddat yoki izohni yangilang." : "Narxingiz, bajarish muddatingiz va qisqa izohni kiriting."}</p>
                            </div>
                            <button className="btn btn-secondary" type="button" onClick={() => setProposalModalJob(null)}>×</button>
                        </div>
                        <form onSubmit={submitProposal} className="form">
                            <label className="field">
                                <span>Taklif narxi (UZS)</span>
                                <input className="input" type="number" min="1" step="1" value={proposalPrice} onChange={(event) => setProposalPrice(event.target.value)} required />
                                <small className="muted">E’lon byudjeti: {Number(proposalModalJob.price || 0).toLocaleString("uz-UZ")} UZS</small>
                            </label>
                            <label className="field">
                                <span>Bajarish muddati</span>
                                <input className="input" type="date" value={proposalDeadline} onChange={(event) => setProposalDeadline(event.target.value)} required />
                            </label>
                            <label className="field">
                                <span>Taklif izohi</span>
                                <textarea className="textarea" maxLength={3000} rows={5} placeholder="Nima qilishingiz va qanday topshirishingizni qisqacha yozing..." value={proposalMessage} onChange={(event) => setProposalMessage(event.target.value)} />
                            </label>
                            <div className="actions">
                                <button className="btn btn-secondary" type="button" onClick={() => setProposalModalJob(null)}>Bekor qilish</button>
                                <button className="btn btn-primary" type="submit" disabled={proposalSubmitting}>
                                    {proposalSubmitting ? "Saqlanmoqda..." : proposalModalExisting ? "Taklifni yangilash" : "Taklifni yuborish"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppLayout>
    )
}
