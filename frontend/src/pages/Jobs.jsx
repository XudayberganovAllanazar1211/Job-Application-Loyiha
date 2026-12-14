import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import { JobImageGallery } from "../components/JobImages"
import JobCard from "../jobs/JobCard"
import { formatDate, formatMoney, formatPrice, formatTimeAgo, jobServices, personName, proposalHighlights, similarJobs, statusLabel } from "../jobs/jobFormat"
import { revealOnNarrowScreen } from "../mobile"
import EditedChip from "../components/EditedChip"
import DeadlineChip from "../components/DeadlineChip"
import { daysUntil } from "../deadline"
import { useNow } from "../useNow"
import LocationInput from "../components/LocationInput"
import { matchesLocationQuery } from "../components/locationUtils"
import { distanceKm } from "../jobs/location"
import ReportJobPanel from "../jobs/ReportJobPanel"
import { canReportJob } from "../jobs/jobReport"
import { t } from "../i18n/index.js"


const FILTER_STORAGE_KEY = "finjob-job-filters"

// Labels are translation keys, translated during render (the language can change).
const PRICE_PRESETS = [
    { labelKey: "jobs.filter.price.upTo100k", min: "", max: "100000" },
    { labelKey: "jobs.filter.price.from100kTo500k", min: "100000", max: "500000" },
    { labelKey: "jobs.filter.price.from500kTo1m", min: "500000", max: "1000000" },
    { labelKey: "jobs.filter.price.over1m", min: "1000000", max: "" }
]

const SORT_OPTIONS = [
    { value: "match", labelKey: "jobs.sort.match" },
    { value: "newest", labelKey: "jobs.sort.newest" },
    { value: "oldest", labelKey: "jobs.sort.oldest" },
    { value: "price_desc", labelKey: "jobs.sort.priceDesc" },
    { value: "price_asc", labelKey: "jobs.sort.priceAsc" },
    { value: "deadline", labelKey: "jobs.sort.deadline" },
    { value: "distance", labelKey: "jobs.sort.distance" },
    { value: "competition", labelKey: "jobs.sort.competition" }
]

const TIME_LABELS = { today: "jobs.filter.time.todayChip", three_days: "jobs.filter.time.threeDays", week: "jobs.filter.time.week", month: "jobs.filter.time.month" }
const DEADLINE_LABELS = { three_days: "jobs.filter.deadline.threeDays", week: "jobs.filter.deadline.week", none: "jobs.filter.deadline.none" }
const OWNER_LABELS = { others: "jobs.filter.owner.others", mine: "jobs.filter.owner.mine", working: "jobs.filter.owner.working" }
const PROPOSAL_LABELS = { none: "jobs.filter.proposals.noneChip", few: "jobs.filter.proposals.fewChip" }
const PROPOSAL_STATUS_LABELS = { accepted: "jobs.proposals.status.accepted", rejected: "jobs.proposals.status.rejected", withdrawn: "jobs.proposals.status.withdrawn" }
const NEARBY_ERRORS = { 1: "jobs.nearby.error.denied", 2: "jobs.nearby.error.unavailable", 3: "jobs.nearby.error.timeout" }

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
    // Whole amount grouped for the interface language ("1 000 000" / "1,000,000").
    return formatPrice(Math.round(Number(value)))
}

// Puts a bold value where {name} stands in a translated text.
function withBold(text, name, value) {
    const [before, after = ""] = text.split(`{${name}}`)
    return <>{before}<strong>{value}</strong>{after}</>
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
                <small>{isYou ? t("jobs.detail.roleYou", { role }) : role}</small>
                <strong>{name}</strong>
            </span>
            {username && <span className="jd-person-go" aria-hidden="true"><Icon name="chevronRight" size={18} /></span>}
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
    // A visitor has no saved jobs, so a "saved only" filter left from an earlier session is ignored.
    const [savedOnly, setSavedOnly] = useState(() => Boolean(localStorage.getItem("token")) && savedFilters.savedOnly === true)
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
    const [ownerFilter, setOwnerFilter] = useState(() => localStorage.getItem("token") && OWNER_LABELS[savedFilters.ownerFilter] ? savedFilters.ownerFilter : "all")
    const [proposalFilter, setProposalFilter] = useState(PROPOSAL_LABELS[savedFilters.proposalFilter] ? savedFilters.proposalFilter : "all")
    const [photosOnly, setPhotosOnly] = useState(savedFilters.photosOnly === true)
    const [profileSkills, setProfileSkills] = useState([])
    const [notice, setNotice] = useState("")
    const [noticeType, setNoticeType] = useState("ok")
    const [loading, setLoading] = useState(true)
    const [actionJobId, setActionJobId] = useState(null)
    const token = localStorage.getItem("token") || ""
    // Visitors without an account can browse open jobs; every action asks them to sign in.
    const isGuest = !token
    const user = isGuest ? null : JSON.parse(localStorage.getItem("user") || "null")
    const navigate = useNavigate()
    const location = useLocation()
    const serviceSearchRef = useRef(null)
    const filterRef = useRef(null)

    const [reportJobId, setReportJobId] = useState(null)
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
                token ? api("/profile", { token }) : null,
                token ? api("/favorites?target_type=job", { token }) : []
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
            setNotice(t("jobs.notice.loadFailed"))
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
            setNearbyError(t("jobs.nearby.error.unsupported"))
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
                setNearbyError(t(NEARBY_ERRORS[error.code] || "jobs.nearby.error.generic"))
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
                token ? api(`/jobs/${selectedJobId}/proposals`, { token }) : []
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
                setNotice(t("jobs.notice.jobUnavailable"))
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
                : minPrice !== "" ? t("jobs.filter.price.from", { min: formatAmount(minPrice) }) : t("jobs.filter.price.upTo", { max: formatAmount(maxPrice) }),
            clear: () => setPriceRange("", "")
        },
        locationFilter.trim() && { key: "location", label: locationFilter.trim(), clear: () => setLocationFilter("") },
        timeFilter !== "all" && { key: "time", label: t(TIME_LABELS[timeFilter]), clear: () => setTimeFilter("all") },
        deadlineFilter !== "all" && { key: "deadline", label: t(DEADLINE_LABELS[deadlineFilter]), clear: () => setDeadlineFilter("all") },
        ownerFilter !== "all" && { key: "owner", label: t(OWNER_LABELS[ownerFilter]), clear: () => setOwnerFilter("all") },
        proposalFilter !== "all" && { key: "proposals", label: t(PROPOSAL_LABELS[proposalFilter]), clear: () => setProposalFilter("all") },
        photosOnly && { key: "photos", label: t("jobs.filter.photosChip"), clear: () => setPhotosOnly(false) },
        savedOnly && { key: "saved", label: t("jobs.filter.savedChip"), clear: () => setSavedOnly(false) }
    ].filter(Boolean)

    const activeFilterCount = activeFilters.length

    const hasSearchOrFilters = Boolean(search.trim() || serviceSearch.trim() || activeFilterCount || sortBy !== "match")

    // Always-visible one-click toggles for the most common filters.
    const quickFilters = [
        { key: "saved", icon: "star", label: t("jobs.filter.savedChip"), active: savedOnly, toggle: () => setSavedOnly(!savedOnly) },
        { key: "today", label: t("jobs.filter.time.todayChip"), active: timeFilter === "today", toggle: () => setTimeFilter(timeFilter === "today" ? "all" : "today") },
        { key: "urgent", label: t("jobs.filter.deadline.threeDays"), active: deadlineFilter === "three_days", toggle: () => setDeadlineFilter(deadlineFilter === "three_days" ? "all" : "three_days") },
        { key: "noproposals", label: t("jobs.filter.proposals.noneChip"), active: proposalFilter === "none", toggle: () => setProposalFilter(proposalFilter === "none" ? "all" : "none") },
        { key: "photos", label: t("jobs.filter.photosChip"), active: photosOnly, toggle: () => setPhotosOnly(!photosOnly) },
        { key: "mine", label: t("jobs.filter.owner.mine"), active: ownerFilter === "mine", toggle: () => setOwnerFilter(ownerFilter === "mine" ? "all" : "mine") }
    ].filter((item) => !isGuest || !["saved", "mine"].includes(item.key))
    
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
            setNotice(result?.msg || t("jobs.notice.favoriteFailed"))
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
                    ? t("jobs.notice.finished")
                    : waiting
                        ? t("jobs.notice.finishWaiting")
                        : (result?.msg || t("jobs.notice.finishFailed"))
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
                    ? t("jobs.notice.finished")
                    : waiting
                        ? t("jobs.notice.finishWaiting")
                        : t("jobs.notice.finishFailed")
            )
            await load()
        } finally {
            setActionJobId(null)
        }
    }

    const cancelWorker = async (job) => {
        const workerName = personName(job.worker_first, job.worker_last, job.worker_username)
        const confirmed = window.confirm(t("jobs.notice.replaceWorkerConfirm", { title: job.title, worker: workerName }))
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
                ? t("jobs.notice.workerRemoved")
                : (result?.msg || t("jobs.notice.genericError"))
        )
        load()
    }

    const reportDone = (tone, text) => {
        setNoticeType(tone)
        setNotice(text)
        if (tone === "ok") setReportJobId(null)
    }


    // Sends a visitor to sign in and brings them back to this job afterwards.
    const requireSignIn = (job) => {
        const search = job?.id ? `?job=${job.id}` : location.search
        navigate("/login", {
            state: {
                messageKey: "jobs.guest.signInToRespond",
                from: { pathname: "/jobs", search, hash: "" }
            }
        })
    }

    const openProposalModal = async (job) => {
        if (isGuest) {
            requireSignIn(job)
            return
        }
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
            setNotice(t("jobs.notice.priceInvalid"))
            return
        }
        if (!proposalDeadline.trim()) {
            setNoticeType("warn")
            setNotice(t("jobs.notice.deadlineRequired"))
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
                setNotice(existingProposal ? t("jobs.notice.proposalUpdated") : t("jobs.notice.proposalSent"))
                const jobId = proposalModalJob.id
                setProposalModalJob(null)
                setProposalModalExisting(null)
                const refreshed = await api(`/jobs/${jobId}/proposals`, { token })
                setProposalsFor(jobId, refreshed)
                await load()
            } else {
                setNoticeType("warn")
                setNotice(result?.msg || t("jobs.notice.proposalNotSent"))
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
            setNotice(result?.msg || t("jobs.notice.proposalChanged"))
            const refreshed = await api(`/jobs/${proposal.job_id}/proposals`, { token })
            setProposalsFor(proposal.job_id, refreshed)
            await load()
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || t("jobs.notice.proposalChangeFailed"))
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
            setNotice(result?.msg || t("jobs.notice.proposalWithdrawn"))
            const refreshed = await api(`/jobs/${proposal.job_id}/proposals`, { token })
            setProposalsFor(proposal.job_id, refreshed)
            await load()
        } else {
            setNoticeType("warn")
            setNotice(result?.msg || t("jobs.notice.withdrawFailed"))
        }
    }

    const detailStatus = String(activeJobDetails?.status || "").trim().toLowerCase()
    const detailIsMyJob = String(activeJobDetails?.user_id) === String(user?.id)
    const detailIsWorker = String(activeJobDetails?.worker_id) === String(user?.id)
    const detailIsParticipant = detailIsMyJob || detailIsWorker
    const detailCanPropose = detailStatus === "active" && !detailIsMyJob && activeJobDetails?.worker_id == null
    const myProposal = proposals.find((item) => String(item.job_id) === String(activeJobDetails?.id) && String(item.worker_id) === String(user?.id) && item.status === "pending")
    const detailCanFinish = detailStatus === "accepted" && ((detailIsMyJob && !activeJobDetails?.owner_finished) || (detailIsWorker && !activeJobDetails?.worker_finished))
    const detailCanReport = canReportJob(activeJobDetails, user?.id)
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
            setNotice(t("jobs.notice.linkCopied"))
        } catch {
            setNoticeType("warn")
            setNotice(t("jobs.notice.copyManually", { url }))
        }
    }

    return (
        <AppLayout
            title={t("jobs.page.title")}
            subtitle={t("jobs.page.subtitle")}
        >
            <div className="card jobs-controls-card" style={{ marginBottom: 18 }}>
                <div className="section-toolbar jobs-toolbar-wrap" style={{ marginBottom: 0 }}>
                    <div className="actions jobs-toolbar">
                        <input className="input jobs-search-input" type="search" placeholder={t("jobs.search.placeholder")} aria-label={t("jobs.search.label")} value={search} onChange={(e) => setSearch(e.target.value)} />
                        <div className="jobs-service-search" ref={serviceSearchRef}>
                            <div className="jobs-service-input-wrap">
                                <input className="input" placeholder={t("jobs.services.placeholder")} value={serviceSearch} onFocus={() => setShowServiceMenu(true)} onChange={(e) => { setServiceSearch(e.target.value); setShowServiceMenu(true) }} />
                                {selectedServices.length > 0 && <span className="jobs-service-count">{selectedServices.length}</span>}
                            </div>
                            {showServiceMenu && (
                                <div className="jobs-service-menu">
                                    {selectedServices.length > 0 && (
                                        <div className="jobs-selected-services">
                                            {selectedServices.map((service) => (
                                                <button type="button" className="jobs-selected-chip" key={service} onClick={() => removeServiceFilter(service)}>{service}<Icon name="x" size={13} /></button>
                                            ))}
                                            <button type="button" className="jobs-clear-services" onClick={clearServiceFilters}>{t("jobs.filter.clear")}</button>
                                        </div>
                                    )}
                                    <div className="jobs-service-results">
                                        {matchingServices.map((service) => (
                                            <button type="button" className="jobs-service-option" key={service} onClick={() => addServiceFilter(service)}>
                                                <span>{service}</span><span>+</span>
                                            </button>
                                        ))}
                                        {!matchingServices.length && <div className="jobs-service-empty">{t("jobs.services.empty")}</div>}
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="jobs-filter-wrap" ref={filterRef}>
                            <button className="btn btn-secondary jobs-filter-button" type="button" onClick={() => setShowFilters((value) => !value)}>
                                <span>{t("jobs.filter.button")}</span>{activeFilterCount > 0 && <b>{activeFilterCount}</b>}
                            </button>
                            {showFilters && (
                                <div className="jobs-filter-panel">
                                    <div className="jobs-filter-title">{t("jobs.filter.title")}</div>
                                    <div className="jobs-filter-section">
                                        <span className="jobs-filter-label">{t("jobs.filter.priceRange")}</span>
                                        <div className="jobs-price-presets">
                                            {PRICE_PRESETS.map((preset) => {
                                                const active = minPrice === preset.min && maxPrice === preset.max
                                                return (
                                                    <button
                                                        type="button"
                                                        key={preset.labelKey}
                                                        className={`jobs-preset ${active ? "active" : ""}`}
                                                        aria-pressed={active}
                                                        onClick={() => active ? setPriceRange("", "") : setPriceRange(preset.min, preset.max)}
                                                    >
                                                        {t(preset.labelKey)}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                    <div className="jobs-filter-grid">
                                        <label><span>{t("jobs.filter.minPrice")}</span><input className="input" type="number" min="0" placeholder="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} /></label>
                                        <label><span>{t("jobs.filter.maxPrice")}</span><input className="input" type="number" min="0" placeholder={t("jobs.filter.noLimit")} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} /></label>
                                        <div style={{ gridColumn: "1 / -1" }}>
                                            <label htmlFor="jobs-location-filter">{t("jobs.filter.location")}</label>
                                            <LocationInput
                                                id="jobs-location-filter"
                                                className="input"
                                                placeholder={t("jobs.filter.locationPlaceholder")}
                                                value={locationFilter}
                                                suggestions={availableLocations}
                                                onChange={setLocationFilter}
                                            />
                                        </div>
                                        {/* Visitors do not receive exact map points, so "near me" is for members. */}
                                        {!isGuest && <div className="fj-nearby-filter" style={{ gridColumn: "1 / -1" }}>
                                            <div className="fj-nearby-filter-head">
                                                <div>
                                                    <strong>{t("jobs.nearby.title")}</strong>
                                                    <small>{t("jobs.nearby.hint")}</small>
                                                </div>
                                                {nearbyPosition ? (
                                                    <button type="button" className="fj-nearby-clear" onClick={() => {
                                                        setNearbyPosition(null)
                                                        if (sortBy === "distance") setSortBy("match")
                                                        setNearbyError("")
                                                    }}>{t("jobs.nearby.turnOff")}</button>
                                                ) : (
                                                    <button type="button" className="fj-nearby-enable" onClick={enableNearbyFilter} disabled={nearbyLoading}>
                                                        {nearbyLoading ? t("jobs.nearby.locating") : t("jobs.nearby.useMyLocation")}
                                                    </button>
                                                )}
                                            </div>
                                            {nearbyPosition && (
                                                <label className="fj-nearby-radius">
                                                    <span>{t("jobs.nearby.distance")}</span>
                                                    <select className="input" value={nearbyRadius} onChange={(event) => setNearbyRadius(event.target.value)}>
                                                        <option value="5">{t("jobs.nearby.radius", { km: 5 })}</option>
                                                        <option value="10">{t("jobs.nearby.radius", { km: 10 })}</option>
                                                        <option value="25">{t("jobs.nearby.radius", { km: 25 })}</option>
                                                        <option value="50">{t("jobs.nearby.radius", { km: 50 })}</option>
                                                        <option value="100">{t("jobs.nearby.radius", { km: 100 })}</option>
                                                    </select>
                                                </label>
                                            )}
                                            <small className="fj-nearby-note">{t("jobs.nearby.note")}</small>
                                            {nearbyError && <small className="fj-nearby-error" role="alert">{nearbyError}</small>}
                                        </div>}
                                        {!isGuest && <label>
                                            <span>{t("jobs.filter.owner.label")}</span>
                                            <select className="input" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
                                                <option value="all">{t("jobs.filter.all")}</option>
                                                <option value="others">{t("jobs.filter.owner.others")}</option>
                                                <option value="mine">{t("jobs.filter.owner.mine")}</option>
                                                <option value="working">{t("jobs.filter.owner.working")}</option>
                                            </select>
                                        </label>}
                                        <label>
                                            <span>{t("jobs.filter.proposals.label")}</span>
                                            <select className="input" value={proposalFilter} onChange={(e) => setProposalFilter(e.target.value)}>
                                                <option value="all">{t("jobs.filter.proposals.any")}</option>
                                                <option value="none">{t("jobs.filter.proposals.none")}</option>
                                                <option value="few">{t("jobs.filter.proposals.few")}</option>
                                            </select>
                                        </label>
                                        <label>
                                            <span>{t("jobs.filter.time.label")}</span>
                                            <select className="input" value={timeFilter} onChange={(e) => setTimeFilter(e.target.value)}>
                                                <option value="all">{t("jobs.filter.all")}</option>
                                                <option value="today">{t("jobs.filter.time.today")}</option>
                                                <option value="three_days">{t("jobs.filter.time.threeDays")}</option>
                                                <option value="week">{t("jobs.filter.time.week")}</option>
                                                <option value="month">{t("jobs.filter.time.month")}</option>
                                            </select>
                                        </label>
                                        <label>
                                            <span>{t("jobs.filter.deadline.label")}</span>
                                            <select className="input" value={deadlineFilter} onChange={(e) => setDeadlineFilter(e.target.value)}>
                                                <option value="all">{t("jobs.filter.all")}</option>
                                                <option value="three_days">{t("jobs.filter.deadline.threeDays")}</option>
                                                <option value="week">{t("jobs.filter.deadline.week")}</option>
                                                <option value="none">{t("jobs.filter.deadline.none")}</option>
                                            </select>
                                        </label>
                                        <label className="jobs-filter-check">
                                            <input type="checkbox" checked={photosOnly} onChange={(e) => setPhotosOnly(e.target.checked)} />
                                            <span>{t("jobs.filter.photosOnly")}</span>
                                        </label>
                                        {!isGuest && <label className="jobs-filter-check">
                                            <input type="checkbox" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} />
                                            <span>{t("jobs.filter.savedOnly")}</span>
                                        </label>}
                                    </div>
                                    <div className="jobs-filter-actions">
                                        <button className="btn btn-secondary" type="button" onClick={clearAllFilters}>{t("jobs.filter.clear")}</button>
                                        <button className="btn btn-primary" type="button" onClick={() => setShowFilters(false)}>{t("jobs.filter.showResults", { count: filtered.length })}</button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="btn btn-secondary" onClick={load} disabled={loading}>{loading ? t("jobs.toolbar.refreshing") : t("jobs.toolbar.refresh")}</button>
                        <button className="btn btn-primary" onClick={() => navigate("/create")}>{t("jobs.postJob")}</button>
                    </div>
                </div>
                <div className="jobs-quick-filters" role="group" aria-label={t("jobs.filter.quickLabel")}>
                    {quickFilters.map((item) => (
                        <button
                            type="button"
                            key={item.key}
                            className={`jobs-quick-chip ${item.active ? "active" : ""}`}
                            aria-pressed={item.active}
                            onClick={item.toggle}
                        >
                            {item.icon && <Icon name={item.icon} size={13} filled={item.active} />}
                            {item.label}
                        </button>
                    ))}
                </div>
                <div className="jobs-filter-note">
                    <span>{withBold(t("jobs.filter.count", { count: jobs.length }), "shown", filtered.length)}</span>
                    {activeFilters.map((item) => (
                        <button type="button" key={item.key} className="jobs-active-chip" onClick={item.clear} aria-label={t("jobs.filter.removeChip", { label: item.label })}>
                            {item.label}<Icon name="x" size={13} />
                        </button>
                    ))}
                    {hasSearchOrFilters && <button type="button" className="jobs-clear-inline" onClick={() => { clearAllFilters(); setSearch("") }}>{t("jobs.filter.clearAll")}</button>}
                    <label className="jobs-sort">
                        <span>{t("jobs.sort.label")}</span>
                        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                            {SORT_OPTIONS.filter((option) => option.value !== "distance" || Boolean(nearbyPosition)).map((option) => <option key={option.value} value={option.value}>{t(option.labelKey)}</option>)}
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
                                            <h2>{t("jobs.forYou.title")}</h2>
                                        </div>
                                        <span className="jobs-count-pill">{t("jobs.forYou.count", { count: recommendationData.recommended.length })}</span>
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
                                                onToggleSave={isGuest ? undefined : toggleFavoriteJob}
                                                onPropose={openProposalModal}
                                            />
                                        ))}
                                    </div>
                                </section>
                            )}

                            <section className="jobs-results">
                                <div className="jobs-section-head">
                                    <div>
                                        <h2>{t("jobs.results.title")}</h2>
                                        <p>{t(hasSearchOrFilters ? "jobs.results.countFiltered" : "jobs.results.count", { count: filtered.length })}</p>
                                    </div>
                                    <div className="jobs-view-toggle" role="group" aria-label={t("jobs.view.label")}>
                                        <button type="button" className={viewMode === "grid" ? "active" : ""} aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")} title={t("jobs.view.gridTitle")}>
                                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z" fill="currentColor" /></svg>
                                            <span>{t("jobs.view.grid")}</span>
                                        </button>
                                        <button type="button" className={viewMode === "list" ? "active" : ""} aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")} title={t("jobs.view.listTitle")}>
                                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1 2h14v3H1zM1 6.5h14v3H1zM1 11h14v3H1z" fill="currentColor" /></svg>
                                            <span>{t("jobs.view.list")}</span>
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
                                            onToggleSave={isGuest ? undefined : toggleFavoriteJob}
                                            onPropose={openProposalModal}
                                        />
                                    ))}
                                </div>
                                {!pagedRanked.length && (
                                    <div className="jobs-empty">
                                        <span className="jobs-empty-icon" aria-hidden="true"><Icon name="search" size={22} /></span>
                                        <strong>{hasSearchOrFilters ? t("jobs.empty.filteredTitle") : t("jobs.empty.title")}</strong>
                                        <span>{hasSearchOrFilters ? t("jobs.empty.filteredText") : t("jobs.empty.text")}</span>
                                        {hasSearchOrFilters
                                            ? <button className="btn btn-secondary" type="button" onClick={() => { clearAllFilters(); setSearch("") }}>{t("jobs.empty.clearFilters")}</button>
                                            : <button className="btn btn-primary" type="button" onClick={() => navigate("/create")}>{t("jobs.postJob")}</button>}
                                    </div>
                                )}
                                {filtered.length > 0 && (
                                    <div className="jobs-pagination">
                                        <div className="jobs-page-size">
                                            <span>{t("jobs.pagination.perPage")}</span>
                                            <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                                                <option value="6">{t("jobs.pagination.option", { count: 6 })}</option>
                                                <option value="12">{t("jobs.pagination.option", { count: 12 })}</option>
                                                <option value="24">{t("jobs.pagination.option", { count: 24 })}</option>
                                                <option value="48">{t("jobs.pagination.option", { count: 48 })}</option>
                                            </select>
                                        </div>
                                        <div className="jobs-page-summary">{t("jobs.pagination.summary", { page, total: totalPages })}</div>
                                        <div className="jobs-page-controls">
                                            <button className="btn btn-secondary" disabled={page === 1} onClick={() => setCurrentPage(Math.max(1, page - 1))} aria-label={t("jobs.pagination.prev")}><Icon name="chevronLeft" size={16} /></button>
                                            <input className="input jobs-page-number" type="number" min="1" max={totalPages} value={page} aria-label={t("jobs.pagination.number")} onChange={(e) => { const next = Number(e.target.value); if (Number.isFinite(next)) setCurrentPage(Math.min(totalPages, Math.max(1, next))) }} />
                                            <span className="jobs-page-total">/ {totalPages}</span>
                                            <button className="btn btn-secondary" disabled={page === totalPages} onClick={() => setCurrentPage(Math.min(totalPages, page + 1))} aria-label={t("jobs.pagination.next")}><Icon name="chevronRight" size={16} /></button>
                                        </div>
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </section>

                <aside className="card jobs-detail-panel jd" aria-label={t("jobs.detail.label")}>
                    {!activeJobDetails ? (
                        <div className="jd-empty">
                            <span className="jobs-empty-icon" aria-hidden="true"><Icon name="clipboard" size={22} /></span>
                            <strong>{t("jobs.detail.emptyTitle")}</strong>
                            <span>{t("jobs.detail.emptyText")}</span>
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
                                        {activeJobDetails.location && <span><Icon name="pin" size={14} />{activeJobDetails.location}</span>}
                                        <span title={activeJobDetails.created_at || ""}><Icon name="clock" size={14} />{formatTimeAgo(activeJobDetails.created_at)}</span>
                                        {detailStatus === "active" && <span><Icon name="chat" size={14} />{t("jobs.proposalCount", { count: Number(activeJobDetails.proposal_count ?? proposals.filter((item) => item.status === "pending").length) || 0 })}</span>}
                                    </div>
                                    <div className="jd-tools">
                                        {!isGuest && <button
                                            type="button"
                                            className={`jd-tool ${favoriteJobIds.includes(Number(activeJobDetails.id)) ? "active" : ""}`}
                                            onClick={() => toggleFavoriteJob(activeJobDetails.id)}
                                            aria-pressed={favoriteJobIds.includes(Number(activeJobDetails.id))}
                                        >
                                            <Icon name="star" size={14} filled={favoriteJobIds.includes(Number(activeJobDetails.id))} />
                                            {favoriteJobIds.includes(Number(activeJobDetails.id)) ? t("jobs.detail.saved") : t("jobs.detail.save")}
                                        </button>}
                                        <button type="button" className="jd-tool" onClick={() => shareJob(activeJobDetails)}>
                                            <Icon name={typeof navigator !== "undefined" && navigator.share ? "share" : "link"} size={14} />
                                            {typeof navigator !== "undefined" && navigator.share ? t("jobs.detail.share") : t("jobs.detail.copyLink")}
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
                                    <h3>{t("jobs.detail.description")}</h3>
                                    <p className="jd-desc">{activeJobDetails.description || t("jobs.noDescription")}</p>
                                </section>

                                <section className="jd-section">
                                    <h3>{t("jobs.detail.people")}</h3>
                                    <div className="jd-people">
                                        <PersonRow
                                            role={t("jobs.detail.client")}
                                            name={personName(activeJobDetails.creator_first, activeJobDetails.creator_last, activeJobDetails.creator_username)}
                                            username={activeJobDetails.creator_username}
                                            isYou={detailIsMyJob}
                                            onOpen={(username) => navigate(`/profiles/${username}`)}
                                        />
                                        {activeJobDetails.worker_id ? (
                                            <PersonRow
                                                role={t("jobs.detail.worker")}
                                                name={personName(activeJobDetails.worker_first, activeJobDetails.worker_last, activeJobDetails.worker_username)}
                                                username={activeJobDetails.worker_username}
                                                isYou={detailIsWorker}
                                                onOpen={(username) => navigate(`/profiles/${username}`)}
                                            />
                                        ) : (
                                            <div className="jd-person pending">
                                                <span className="jd-avatar" aria-hidden="true">?</span>
                                                <span className="jd-person-text"><small>{t("jobs.detail.worker")}</small><strong>{t("jobs.detail.notChosen")}</strong></span>
                                            </div>
                                        )}
                                    </div>
                                    {detailStatus === "accepted" && (
                                        <div className="jd-progress">
                                            <span className={activeJobDetails.owner_finished ? "done" : ""}><Icon name={activeJobDetails.owner_finished ? "check" : "circle"} size={14} />{t("jobs.detail.clientFinished")}</span>
                                            <span className={activeJobDetails.worker_finished ? "done" : ""}><Icon name={activeJobDetails.worker_finished ? "check" : "circle"} size={14} />{t("jobs.detail.workerFinished")}</span>
                                        </div>
                                    )}
                                </section>

                                <section className="jd-section">
                                    <h3>{t("jobs.detail.info")}</h3>
                                    <dl className="jd-facts">
                                        <div><dt>{t("jobs.detail.posted")}</dt><dd>{formatDate(activeJobDetails.created_at)}</dd></div>
                                        <div><dt>{t("jobs.detail.deadline")}</dt><dd>{activeJobDetails.deadline ? formatDate(activeJobDetails.deadline) : t("jobs.detail.noDeadline")}</dd></div>
                                        {activeJobDetails.edited_at && <div><dt>{t("jobs.edited.chip")}</dt><dd>{formatDate(activeJobDetails.edited_at)}</dd></div>}
                                        <div><dt>{t("jobs.detail.number")}</dt><dd>#{activeJobDetails.id}</dd></div>
                                    </dl>
                                </section>

                                {detailStatus === "active" && (detailIsMyJob || myProposal) && (
                                    <section className="jd-section">
                                        <h3>{t("jobs.proposals.title")} {proposals.length > 0 && <span className="jobs-count-pill">{proposals.length}</span>}</h3>
                                        {proposalLoading ? (
                                            <div className="jd-muted">{t("jobs.proposals.loading")}</div>
                                        ) : !proposals.length ? (
                                            <div className="jd-muted">{t("jobs.proposals.empty")}</div>
                                        ) : (
                                            <div className="jd-proposals">
                                                {proposals.map((proposal) => (
                                                    <div key={proposal.id} className={`jd-proposal status-${proposal.status}`}>
                                                        <div className="jd-proposal-head">
                                                            <span className="jd-avatar" aria-hidden="true">{initials(personName(proposal.first_name, proposal.last_name, proposal.username))}</span>
                                                            <span className="jd-person-text">
                                                                <strong>{personName(proposal.first_name, proposal.last_name, proposal.username)}</strong>
                                                                <small>@{proposal.username} · <span className="jd-rating">{Number(proposal.average_rating || 0).toFixed(1)}<Icon name="star" size={11} filled /></span></small>
                                                            </span>
                                                            <strong className="jd-proposal-price">{formatMoney(proposal.price)}</strong>
                                                        </div>
                                                        <div className="jd-proposal-tags">
                                                            {proposalBadges.cheapestId === proposal.id && <span className="jd-flag cheap">{t("jobs.proposals.cheapest")}</span>}
                                                            {proposalBadges.topRatedId === proposal.id && <span className="jd-flag rated">{t("jobs.proposals.topRated")}</span>}
                                                            <span><Icon name="hourglass" size={12} />{proposal.deadline ? formatDate(proposal.deadline) : "—"}</span>
                                                            {proposal.status !== "pending" && <span>{PROPOSAL_STATUS_LABELS[proposal.status] ? t(PROPOSAL_STATUS_LABELS[proposal.status]) : proposal.status}</span>}
                                                        </div>
                                                        {proposal.message && <p className="jd-proposal-msg">{proposal.message}</p>}
                                                        {detailIsMyJob && proposal.status === "pending" && (
                                                            <div className="jd-proposal-actions">
                                                                <button className="btn btn-primary" disabled={proposalActionId === proposal.id} onClick={() => updateProposal(proposal, "accept")}>
                                                                    {proposalActionId === proposal.id ? t("jobs.saving") : t("jobs.proposals.accept")}
                                                                </button>
                                                                <button className="btn btn-secondary" disabled={proposalActionId === proposal.id} onClick={() => updateProposal(proposal, "reject")}>{t("jobs.proposals.reject")}</button>
                                                                <button className="btn btn-secondary" onClick={() => proposal.username && navigate(`/profiles/${proposal.username}`)}>{t("jobs.proposals.profile")}</button>
                                                            </div>
                                                        )}
                                                        {!detailIsMyJob && String(proposal.worker_id) === userId && proposal.status === "pending" && (
                                                            <div className="jd-proposal-actions">
                                                                <button className="btn btn-secondary" disabled={proposalActionId === proposal.id} onClick={() => withdrawProposal(proposal)}>{t("jobs.proposals.withdraw")}</button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                )}

                                {reportJobId === activeJobDetails.id && detailCanReport && (
                                    <ReportJobPanel
                                        key={activeJobDetails.id}
                                        job={activeJobDetails}
                                        userId={user?.id}
                                        token={token}
                                        className="jd-section"
                                        onDone={reportDone}
                                        onCancel={() => setReportJobId(null)}
                                    />
                                )}

                                {similar.length > 0 && (
                                    <section className="jd-section">
                                        <h3>{t("jobs.similar.title")}</h3>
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
                                {isGuest && detailStatus === "active" && <p className="jd-guest-note">{t("jobs.guest.note")}</p>}
                                {detailCanPropose && <button className="btn btn-primary" onClick={() => openProposalModal(activeJobDetails)}>{myProposal?.status === "pending" ? t("jobs.actions.editProposal") : t("jobs.actions.sendProposal")}</button>}
                                {detailIsMyJob && detailStatus === "payment_pending" && <button className="btn btn-primary" onClick={() => navigate(`/payments/job/${activeJobDetails.id}`)}>{t("jobs.actions.pay")}</button>}
                                {detailCanFinish && detailIsParticipant && <button className="btn btn-success" disabled={actionJobId === activeJobDetails.id} onClick={() => detailIsWorker ? finishJobWorker(activeJobDetails.id) : finishJobSeeker(activeJobDetails)}>{actionJobId === activeJobDetails.id ? t("jobs.actions.finishing") : t("jobs.actions.finish")}</button>}
                                {detailIsParticipant && <button className="btn btn-secondary" onClick={() => navigate(`/chat/${activeJobDetails.id}`, { state: { job: activeJobDetails } })}><Icon name="chat" size={16} />{t("jobs.actions.chat")}</button>}
                                {detailIsParticipant && detailStatus === "finished" && <button className="btn btn-secondary" onClick={() => navigate(`/rating/${activeJobDetails.id}`, { state: { job: activeJobDetails } })}><Icon name="star" size={16} />{t("jobs.actions.rate")}</button>}
                                {detailIsMyJob && detailStatus === "active" && <button className="btn btn-secondary" onClick={() => navigate(`/jobs/${activeJobDetails.id}/edit`)}><Icon name="pencil" size={16} />{t("jobs.actions.edit")}</button>}
                                {detailIsMyJob && detailCanFinish && <button className="btn btn-warn" onClick={() => cancelWorker(activeJobDetails)}>{t("jobs.actions.replaceWorker")}</button>}
                                {detailCanReport && <button className="btn btn-secondary" onClick={() => setReportJobId(reportJobId === activeJobDetails.id ? null : activeJobDetails.id)}><Icon name="flag" size={16} />{t("jobs.actions.report")}</button>}
                                {detailIsWorker && detailStatus === "payment_pending" && <span className="jd-note">{t("jobs.actions.waitingPayment")}</span>}
                                {detailIsParticipant && detailStatus === "accepted" && Boolean(activeJobDetails.owner_finished || activeJobDetails.worker_finished) && <span className="jd-note">{t("jobs.actions.waitingOtherSide")}</span>}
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
                                <h2>{proposalModalJob.title}</h2>
                                <p className="muted">{proposalModalExisting ? t("jobs.proposalForm.editHint") : t("jobs.proposalForm.sendHint")}</p>
                            </div>
                            <button className="btn btn-secondary" type="button" aria-label={t("jobs.proposalForm.close")} onClick={() => setProposalModalJob(null)}><Icon name="x" size={16} /></button>
                        </div>
                        <form onSubmit={submitProposal} className="form">
                            <label className="field">
                                <span>{t("jobs.proposalForm.price")}</span>
                                <input className="input" type="number" min="1" step="1" value={proposalPrice} onChange={(event) => setProposalPrice(event.target.value)} required />
                                <small className="muted">{t("jobs.proposalForm.budget", { amount: formatMoney(proposalModalJob.price || 0) })}</small>
                            </label>
                            <label className="field">
                                <span>{t("jobs.proposalForm.deadline")}</span>
                                <input className="input" type="date" value={proposalDeadline} onChange={(event) => setProposalDeadline(event.target.value)} required />
                            </label>
                            <label className="field">
                                <span>{t("jobs.proposalForm.message")}</span>
                                <textarea className="textarea" maxLength={3000} rows={5} placeholder={t("jobs.proposalForm.messagePlaceholder")} value={proposalMessage} onChange={(event) => setProposalMessage(event.target.value)} />
                            </label>
                            <div className="actions">
                                <button className="btn btn-secondary" type="button" onClick={() => setProposalModalJob(null)}>{t("jobs.cancel")}</button>
                                <button className="btn btn-primary" type="submit" disabled={proposalSubmitting}>
                                    {proposalSubmitting ? t("jobs.saving") : proposalModalExisting ? t("jobs.proposalForm.update") : t("jobs.proposalForm.submit")}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppLayout>
    )
}
