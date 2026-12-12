import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { searchLocalLocations, normalizeLocation, parsePhotonLocationResults, locationKindLabel } from "./locationUtils"
import MapLocationPicker from "./MapLocationPicker"
import { t } from "../i18n/index.js"

const EMPTY_LOCATION_OPTIONS = []
const PHOTON_API_URL = import.meta.env.VITE_PHOTON_API_URL || "https://photon.komoot.io/api/"

export default function LocationInput({
    value,
    onChange,
    onMapSelect,
    token = "",
    initialPosition = null,
    suggestions = [],
    placeholder = t("create.location.inputPlaceholder"),
    className = "input",
    id,
    invalid = false,
    onBlur
}) {
    const [open, setOpen] = useState(false)
    const [mapOpen, setMapOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(0)
    const [remoteSearch, setRemoteSearch] = useState({ query: "", results: [], status: "idle" })
    const searchCache = useRef(new Map())
    const listId = id ? `${id}-suggestions` : "finjob-location-suggestions"
    const currentQuery = String(value || "").trim()
    const remoteQuery = currentQuery.slice(0, 100)
    const localOptions = useMemo(
        () => searchLocalLocations(currentQuery, "", 30),
        [currentQuery]
    )
    const remoteOptions = remoteSearch.query === remoteQuery ? remoteSearch.results : EMPTY_LOCATION_OPTIONS
    const searchState = remoteQuery.length < 3
        ? "idle"
        : remoteSearch.query === remoteQuery
            ? remoteSearch.status
            : open ? "waiting" : "idle"

    useEffect(() => {
        if (!open || currentQuery.length < 3) return undefined
        const query = remoteQuery
        if (query.length < 3) return undefined

        const cacheKey = normalizeLocation(query)
        const cached = searchCache.current.get(cacheKey)
        const controller = new AbortController()
        const timer = window.setTimeout(async () => {
            if (cached !== undefined) {
                setRemoteSearch({ query, results: cached, status: cached.length ? "ready" : "empty" })
                return
            }

            setRemoteSearch({ query, results: [], status: "loading" })
            try {
                const searchUrl = new URL(PHOTON_API_URL)
                searchUrl.search = new URLSearchParams({ q: query, countrycode: "UZ", limit: "20", lang: "uz" }).toString()
                const response = await fetch(searchUrl, { signal: controller.signal, headers: { Accept: "application/json" } })
                if (!response.ok) throw new Error("Photon HTTP " + response.status)
                const payload = await response.json()
                if (controller.signal.aborted) return
                const found = parsePhotonLocationResults(payload)
                if (found.length) searchCache.current.set(cacheKey, found)
                if (searchCache.current.size > 100) {
                    const oldestKey = searchCache.current.keys().next().value
                    searchCache.current.delete(oldestKey)
                }
                setRemoteSearch({ query, results: found, status: found.length ? "ready" : "empty" })
            } catch (error) {
                if (controller.signal.aborted || error?.name === "AbortError") return
                setRemoteSearch({ query, results: [], status: "error" })
            }
        }, cached !== undefined ? 0 : 220)

        return () => {
            window.clearTimeout(timer)
            controller.abort()
        }
    }, [remoteQuery, open, currentQuery])

    const options = useMemo(() => {
        const unique = new Map()
        const allItems = [...remoteOptions, ...localOptions, ...suggestions]

        for (const item of allItems) {
            const label = typeof item === "string" ? item.trim() : String(item?.label || "").trim()
            const key = normalizeLocation(label)
            if (!label || !key || unique.has(key)) continue
            unique.set(key, typeof item === "string"
                ? { label, primary: label, context: "", kind: "", coordinates: null }
                : { ...item, label, primary: item.primary || label })
        }

        return [...unique.values()].slice(0, 30)
    }, [localOptions, remoteOptions, suggestions])

    const customValue = String(value || "").trim()
    const customOnly = options.length === 0 && Boolean(customValue) && !["waiting", "loading"].includes(searchState)
    const displayOptions = customOnly
        ? [{ label: customValue, primary: customValue, context: "", kind: t("create.location.kind.custom"), coordinates: null }]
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
                                {option.kind && <span className="fj-location-option-kind">{locationKindLabel(option.kind)}</span>}
                                {index === activeIndex && <span className="fj-location-option-enter" aria-hidden="true">Enter ↵</span>}
                            </button>
                        ))}
                        {["waiting", "loading"].includes(searchState) && <div className="fj-location-search-status" role="status">{t("create.location.searchingMore")}</div>}
                        {remoteOptions.length > 0 && <div className="fj-location-attribution">{t("create.location.osm")}</div>}
                    </div>
                )}
                {open && displayOptions.length === 0 && ["waiting", "loading"].includes(searchState) && (
                    <div className="fj-location-search-status" role="status" aria-live="polite">
                        <span className="fj-location-search-spinner" aria-hidden="true" />
                        {t("create.location.searching")}
                    </div>
                )}
                {open && searchState === "error" && (
                    <div className="fj-location-search-status" role="status">
                        {t("create.location.searchDown")}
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
                {t("create.location.pickOnMap")}
            </button>
            {mapOpen && (
                <MapLocationPicker
                    open={mapOpen}
                    initialQuery={value || ""}
                    initialPosition={initialPosition}
                    token={token}
                    onClose={closeMap}
                    onConfirm={confirmMapSelection}
                />
            )}
        </div>
    )
}
