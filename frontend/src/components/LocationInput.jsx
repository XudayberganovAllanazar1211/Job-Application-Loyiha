import { useMemo, useState } from "react"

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
    const listId = id ? `${id}-suggestions` : "finjob-location-suggestions"

    const options = useMemo(() => {
        const unique = new Map()
        for (const item of [...LOCATIONS.map((location) => location.name), ...suggestions]) {
            const name = String(item || "").trim()
            const key = normalizeLocation(name)
            if (name && key && !unique.has(key)) unique.set(key, name)
        }
        const query = normalizeLocation(value)
        const all = [...unique.values()]
        if (!query) return all.slice(0, 8)
        return all.filter((name) => {
            const terms = locationTerms(name)
            return terms.some((term) => term.includes(query) || query.includes(term))
                || normalizeLocation(name).includes(query)
        }).slice(0, 8)
    }, [suggestions, value])

    // Keep free-form locations usable when they are not in the curated suggestions.
    const customValue = String(value || "").trim()
    const customOnly = options.length === 0 && Boolean(customValue)
    const displayOptions = customOnly ? [customValue] : options

    const choose = (location) => {
        onChange(location)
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
                    {displayOptions.map((location, index) => (
                        <button
                            type="button"
                            id={`${listId}-${index}`}
                            key={normalizeLocation(location)}
                            className={`fj-location-option${index === activeIndex ? " active" : ""}`}
                            role="option"
                            aria-selected={index === activeIndex}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => choose(location)}
                        >
                            <span className="fj-location-option-icon" aria-hidden="true">⌖</span>
                            <span className="fj-location-option-copy">
                                <span className="fj-location-option-name">{location}</span>
                                {customOnly && <small className="fj-location-option-detail">Kiritilgan manzilni ishlatish</small>}
                            </span>
                            {index === activeIndex && <span className="fj-location-option-enter" aria-hidden="true">Enter ↵</span>}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
