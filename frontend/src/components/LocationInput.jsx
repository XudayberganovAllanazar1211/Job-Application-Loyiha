import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api } from "../api"
import { LOCATION_REGIONS, LOCATIONS, locationTerms, normalizeLocation } from "./locationUtils"
import MapLocationPicker from "./MapLocationPicker"

const EMPTY_LOCATION_OPTIONS = []

export default function LocationInput({
    value,
    onChange,
    onMapSelect,
    initialPosition = null,
    suggestions = [],
    placeholder = "Shahar, tuman yoki viloyatni kiriting",
    className = "input",
    id,
    invalid = false,
    onBlur
}) {
    const [open, setOpen] = useState(false)
    const [mapOpen, setMapOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(0)
    const [selectedRegion, setSelectedRegion] = useState("")
    const [remoteSearch, setRemoteSearch] = useState({ query: "", results: [], status: "idle" })
    const searchCache = useRef(new Map())
    const listId = id ? `${id}-suggestions` : "finjob-location-suggestions"
    const currentQuery = String(value || "").trim()
    const remoteQuery = [currentQuery, selectedRegion].filter(Boolean).filter((part, index, all) =>
        all.findIndex((item) => normalizeLocation(item) === normalizeLocation(part)) === index
    ).join(", ").slice(0, 100)
    const remoteOptions = remoteSearch.query === remoteQuery ? remoteSearch.results : EMPTY_LOCATION_OPTIONS
    const searchState = remoteQuery.length < 3
        ? "idle"
        : remoteSearch.query === remoteQuery
            ? remoteSearch.status
            : open ? "waiting" : "idle"

    useEffect(() => {
        if (!open) return undefined
        const query = [String(value || "").trim(), selectedRegion].filter(Boolean).filter((part, index, all) =>
            all.findIndex((item) => normalizeLocation(item) === normalizeLocation(part)) === index
        ).join(", ")
        if (query.length < 3) return undefined

        const cacheKey = normalizeLocation(query)
        const cached = searchCache.current.get(cacheKey)
        const controller = new AbortController()
        const timer = window.setTimeout(async () => {
            if (cached) {
                setRemoteSearch({ query, results: cached, status: cached.length ? "ready" : "empty" })
                return
            }

            setRemoteSearch({ query, results: [], status: "loading" })
            const result = await api(`/location-search?q=${encodeURIComponent(query)}`, {
                signal: controller.signal
            })
            if (controller.signal.aborted) return

            if (result?.ok && Array.isArray(result.results)) {
                const found = result.results.filter((item) => item && item.label)
                searchCache.current.set(cacheKey, found)
                if (searchCache.current.size > 100) {
                    const oldestKey = searchCache.current.keys().next().value
                    searchCache.current.delete(oldestKey)
                }
                setRemoteSearch({ query, results: found, status: found.length ? "ready" : "empty" })
            } else {
                setRemoteSearch({ query, results: [], status: "error" })
            }
        }, cached ? 0 : 500)

        return () => {
            window.clearTimeout(timer)
            controller.abort()
        }
    }, [value, open, selectedRegion])

    const options = useMemo(() => {
        const query = normalizeLocation(value)
        const unique = new Map()
        const localItems = [...LOCATIONS.map((item) => item.name), ...suggestions]
        const allItems = query ? [...remoteOptions, ...localItems] : localItems

        for (const item of allItems) {
            const label = typeof item === "string" ? item.trim() : String(item?.label || "").trim()
            const key = normalizeLocation(label)
            if (!label || !key || unique.has(key)) continue
            unique.set(key, typeof item === "string"
                ? { label, primary: label, context: "", kind: "", coordinates: null }
                : { ...item, label, primary: item.primary || label })
        }

        const all = [...unique.values()]
        if (!query) return all.slice(0, 10)

        // Photon already ranks typo-tolerant results; don't discard valid fuzzy matches.
        const remoteLabels = new Set(remoteOptions.map((item) => normalizeLocation(item.label)))
        const remoteMatches = all.filter((item) => remoteLabels.has(normalizeLocation(item.label)))
        const localMatches = all.filter((item) => {
            if (remoteLabels.has(normalizeLocation(item.label))) return false
            const terms = locationTerms(item.label)
            return terms.some((term) => term.includes(query) || query.includes(term))
                || normalizeLocation(item.label).includes(query)
        })
        return [...remoteMatches, ...localMatches].slice(0, 12)
    }, [remoteOptions, suggestions, value])

    const customValue = String(value || "").trim()
    const customOnly = options.length === 0 && Boolean(customValue) && !["waiting", "loading"].includes(searchState)
    const displayOptions = customOnly
        ? [{ label: customValue, primary: customValue, context: "", kind: "Kiritilgan manzil", coordinates: null }]
        : options

    const choose = (option) => {
        onChange(option.label)
        const coordinates = option.coordinates
        if (Array.isArray(coordinates) && coordinates.length >= 2) {
            const longitude = Number(coordinates[0])
            const latitude = Number(coordinates[1])
            if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
                onMapSelect?.({ location: option.label, latitude, longitude })
            }
        }
        setOpen(false)
        setActiveIndex(0)
    }

    const closeMap = useCallback(() => setMapOpen(false), [])
    const confirmMapSelection = useCallback((selection) => {
        onChange(selection.location)
        onMapSelect?.(selection)
        setOpen(false)
        setMapOpen(false)
    }, [onChange, onMapSelect])

    const handleKeyDown = (event) => {
        if (event.key === "Escape") {
            setOpen(false)
            return
        }
        if (event.key === "ArrowDown" && displayOptions.length) {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((index) => (index + 1) % displayOptions.length)
        } else if (event.key === "ArrowUp" && displayOptions.length) {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((index) => (index - 1 + displayOptions.length) % displayOptions.length)
        } else if (event.key === "Enter" && open && displayOptions[activeIndex]) {
            event.preventDefault()
            choose(displayOptions[activeIndex])
        }
    }

    return (
        <div className="fj-location-field">
            <label className="fj-location-region-field" htmlFor={id ? `${id}-region` : "finjob-location-region"}>
                <span>Viloyat yoki hudud</span>
                <select
                    id={id ? `${id}-region` : "finjob-location-region"}
                    className="input fj-location-region-select"
                    value={selectedRegion}
                    onChange={(event) => {
                        const region = event.target.value
                        setSelectedRegion(region)
                        if (region && !String(value || "").trim()) onChange(region)
                    }}
                >
                    <option value="">Barcha hududlar</option>
                    {LOCATION_REGIONS.map((region) => (
                        <option key={region.name} value={region.name}>{region.name}</option>
                    ))}
                </select>
            </label>
            <div className="fj-location-input-wrap">
                <input
                    id={id}
                    className={`${className}${invalid ? " invalid" : ""}`}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open && displayOptions.length > 0}
                    aria-controls={listId}
                    aria-activedescendant={open && displayOptions[activeIndex] ? `${listId}-${activeIndex}` : undefined}
                    autoComplete="off"
                    maxLength={100}
                    placeholder={placeholder}
                    value={value}
                    onChange={(event) => {
                        onChange(event.target.value)
                        setActiveIndex(0)
                        setOpen(true)
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={(event) => {
                        window.setTimeout(() => setOpen(false), 120)
                        onBlur?.(event)
                    }}
                    onKeyDown={handleKeyDown}
                    aria-invalid={invalid}
                />
                {open && displayOptions.length > 0 && (
                    <div className="fj-location-menu" id={listId} role="listbox">
                        {displayOptions.map((option, index) => (
                            <button
                                type="button"
                                id={`${listId}-${index}`}
                                key={normalizeLocation(option.label)}
                                className={`fj-location-option${index === activeIndex ? " active" : ""}`}
                                role="option"
                                aria-selected={index === activeIndex}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => choose(option)}
                            >
                                <span className="fj-location-option-icon" aria-hidden="true">⌖</span>
                                <span className="fj-location-option-copy">
                                    <span className="fj-location-option-name">{option.primary}</span>
                                    {option.context && <small className="fj-location-option-detail">{option.context}</small>}
                                </span>
                                {option.kind && <span className="fj-location-option-kind">{option.kind}</span>}
                                {index === activeIndex && <span className="fj-location-option-enter" aria-hidden="true">Enter ↵</span>}
                            </button>
                        ))}
                        {remoteOptions.length > 0 && <div className="fj-location-attribution">© OpenStreetMap contributors</div>}
                    </div>
                )}
                {open && ["waiting", "loading"].includes(searchState) && (
                    <div className="fj-location-search-status" role="status" aria-live="polite">
                        <span className="fj-location-search-spinner" aria-hidden="true" />
                        Xaritadan shahar, tuman va ko‘chalar qidirilmoqda…
                    </div>
                )}
                {open && searchState === "error" && (
                    <div className="fj-location-search-status" role="status">
                        Xaritadan qidiruv vaqtincha ishlamayapti. Manzilni qo‘lda kiritishingiz mumkin.
                    </div>
                )}
            </div>
            <button
                type="button"
                className="fj-location-map-button"
                onClick={() => {
                    setOpen(false)
                    setMapOpen(true)
                }}
            >
                <span aria-hidden="true">⌖</span>
                Xaritadan tanlash
            </button>
            {mapOpen && (
                <MapLocationPicker
                    open={mapOpen}
                    initialQuery={value || ""}
                    initialPosition={initialPosition}
                    onClose={closeMap}
                    onConfirm={confirmMapSelection}
                />
            )}
        </div>
    )
}
