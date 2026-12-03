import { useEffect, useMemo, useRef, useState } from "react"
import { api } from "../api"

const LOCATIONS = [
    { name: "Toshkent shahri", aliases: ["Tashkent", "Ташкент", "Toshkent City"] },
    { name: "Toshkent viloyati", aliases: ["Tashkent Region", "Ташкентская область"] },
    { name: "Andijon", aliases: ["Andijan", "Андижан"] },
    { name: "Andijon viloyati", aliases: ["Andijan Region", "Андижанская область"] },
    { name: "Buxoro", aliases: ["Bukhara", "Бухара"] },
    { name: "Buxoro viloyati", aliases: ["Bukhara Region", "Бухарская область"] },
    { name: "Farg‘ona", aliases: ["Fergana", "Фергана"] },
    { name: "Farg‘ona viloyati", aliases: ["Fergana Region", "Ферганская область"] },
    { name: "Jizzax", aliases: ["Jizzakh", "Джизак"] },
    { name: "Jizzax viloyati", aliases: ["Jizzakh Region", "Джизакская область"] },
    { name: "Xiva", aliases: ["Khiva", "Хива"] },
    { name: "Xorazm viloyati", aliases: ["Khorezm", "Хорезмская область"] },
    { name: "Namangan", aliases: ["Наманган"] },
    { name: "Namangan viloyati", aliases: ["Namangan Region", "Наманганская область"] },
    { name: "Navoiy", aliases: ["Navoi", "Навои"] },
    { name: "Navoiy viloyati", aliases: ["Navoi Region", "Навоийская область"] },
    { name: "Nukus", aliases: ["Нукус"] },
    { name: "Qoraqalpog‘iston Respublikasi", aliases: ["Karakalpakstan", "Каракалпакстан"] },
    { name: "Qarshi", aliases: ["Karshi", "Карши"] },
    { name: "Qashqadaryo viloyati", aliases: ["Kashkadarya", "Кашкадарьинская область"] },
    { name: "Samarqand", aliases: ["Samarkand", "Самарканд"] },
    { name: "Samarqand viloyati", aliases: ["Samarkand Region", "Самаркандская область"] },
    { name: "Guliston", aliases: ["Gulistan", "Гулистан"] },
    { name: "Sirdaryo viloyati", aliases: ["Syrdarya", "Сырдарьинская область"] },
    { name: "Termiz", aliases: ["Termez", "Термез"] },
    { name: "Surxondaryo viloyati", aliases: ["Surkhandarya", "Сурхандарьинская область"] },
    { name: "Urganch", aliases: ["Urgench", "Ургенч"] }
]

export function normalizeLocation(value) {
    return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase()
        .replace(/[‘’'\u02bc`]/g, "")
        .replace(/[–—-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function locationTerms(value) {
    const query = normalizeLocation(value)
    if (!query) return []
    const match = LOCATIONS.find((item) =>
        normalizeLocation(item.name) === query ||
        item.aliases.some((alias) => normalizeLocation(alias) === query)
    )
    return match ? [match.name, ...match.aliases].map(normalizeLocation) : [query]
}

export function matchesLocationQuery(location, query) {
    const target = normalizeLocation(location)
    return locationTerms(query).some((term) => term && target.includes(term))
}

export default function LocationInput({
    value,
    onChange,
    suggestions = [],
    placeholder = "Shahar, tuman yoki viloyatni kiriting",
    className = "input",
    id,
    invalid = false,
    onBlur
}) {
    const [open, setOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(0)
    const [remoteOptions, setRemoteOptions] = useState([])
    const [searchState, setSearchState] = useState("idle")
    const searchCache = useRef(new Map())
    const selectedValue = useRef("")
    const listId = id ? `${id}-suggestions` : "finjob-location-suggestions"

    useEffect(() => {
        const query = String(value || "").trim()
        if (selectedValue.current && selectedValue.current === query) {
            selectedValue.current = ""
            setSearchState("idle")
            setRemoteOptions([])
            return undefined
        }
        selectedValue.current = ""

        if (query.length < 3) {
            setRemoteOptions([])
            setSearchState("idle")
            return undefined
        }

        const cacheKey = query.toLocaleLowerCase()
        if (searchCache.current.has(cacheKey)) {
            const cached = searchCache.current.get(cacheKey)
            setRemoteOptions(cached)
            setSearchState(cached.length ? "ready" : "empty")
            return undefined
        }

        setRemoteOptions([])
        setSearchState("waiting")
        const controller = new AbortController()
        const timer = window.setTimeout(async () => {
            setSearchState("loading")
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
                setRemoteOptions(found)
                setSearchState(found.length ? "ready" : "empty")
            } else {
                setRemoteOptions([])
                setSearchState("error")
            }
        }, 500)

        return () => {
            window.clearTimeout(timer)
            controller.abort()
        }
    }, [value])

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
                ? { label, primary: label, context: "", kind: "" }
                : { ...item, label, primary: item.primary || label })
        }

        const all = [...unique.values()]
        if (!query) return all.slice(0, 10)

        // Photon already ranks fuzzy matches; don't discard valid typo-tolerant results
        // just because the returned spelling does not literally contain the query.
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

    // Users can still enter an address when map data has no matching feature.
    const customValue = String(value || "").trim()
    const customOnly = options.length === 0 && Boolean(customValue) && !["waiting", "loading"].includes(searchState)
    const displayOptions = customOnly
        ? [{ label: customValue, primary: customValue, context: "", kind: "Kiritilgan manzil" }]
        : options

    const choose = (option) => {
        selectedValue.current = option.label
        onChange(option.label)
        setRemoteOptions([])
        setOpen(false)
        setActiveIndex(0)
    }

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
            <input
                id={id}
                className={`${className}${invalid ? " invalid" : ""}`}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open && displayOptions.length > 0}
                aria-controls={listId}
                aria-activedescendant={open && displayOptions[activeIndex] ? `${listId}-${activeIndex}` : undefined}
                autoComplete="off"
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
    )
}
