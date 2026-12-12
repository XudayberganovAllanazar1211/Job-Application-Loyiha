// Interface language: Uzbek (default), Russian and English.
//
// t("jobs.title") looks the key up in the current language, falls back to Uzbek, then to
// the key itself. Placeholders use {name}: t("jobs.count", { count: 3 }). A value may be
// an object of plural forms ({ one, few, many, other }) chosen by vars.count.
// This module has no React or Vite dependency, so plain modules and node tests can use it.
import { catalogs } from "./catalog.js"

export const LANGUAGES = [
    { code: "uz", label: "O‘zbekcha", short: "UZ", locale: "uz-UZ" },
    { code: "ru", label: "Русский", short: "RU", locale: "ru-RU" },
    { code: "en", label: "English", short: "EN", locale: "en-US" }
]
export const DEFAULT_LANGUAGE = "uz"
const STORAGE_KEY = "finjob-lang"
const CODES = LANGUAGES.map((item) => item.code)

function isLanguage(value) {
    return CODES.includes(value)
}

function readStoredLanguage() {
    try {
        const stored = globalThis.localStorage?.getItem(STORAGE_KEY)
        return isLanguage(stored) ? stored : DEFAULT_LANGUAGE
    } catch {
        return DEFAULT_LANGUAGE
    }
}

let current = readStoredLanguage()
const listeners = new Set()

function applyDocumentLanguage() {
    if (typeof document !== "undefined") document.documentElement.lang = current
}
applyDocumentLanguage()

export function getLanguage() {
    return current
}

export function getLocale(language = current) {
    return LANGUAGES.find((item) => item.code === language)?.locale || "uz-UZ"
}

export function setLanguage(language) {
    if (!isLanguage(language) || language === current) return
    current = language
    try {
        globalThis.localStorage?.setItem(STORAGE_KEY, language)
    } catch {
        // Private mode or blocked storage: the choice simply is not remembered.
    }
    applyDocumentLanguage()
    listeners.forEach((listener) => listener(language))
}

export function subscribeLanguage(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

const pluralRules = {}
function pluralForm(value, count, language) {
    const rules = pluralRules[language] || (pluralRules[language] = new Intl.PluralRules(getLocale(language)))
    const form = rules.select(Number(count) || 0)
    return value[form] ?? value.other ?? Object.values(value)[0]
}

export function hasTranslation(key, language = current) {
    return catalogs[language]?.[key] != null
}

export function t(key, vars) {
    let language = current
    let value = catalogs[language]?.[key]
    if (value == null) {
        language = DEFAULT_LANGUAGE
        value = catalogs[DEFAULT_LANGUAGE]?.[key]
    }
    if (value == null) return key
    if (typeof value === "object") value = pluralForm(value, vars?.count, language)
    if (!vars) return value
    return value.replace(/\{(\w+)\}/g, (match, name) => (vars[name] ?? match))
}
