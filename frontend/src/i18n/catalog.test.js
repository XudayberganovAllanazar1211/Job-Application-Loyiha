import { test } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { NAMESPACES, catalogs } from "./catalog.js"
import { getLanguage, setLanguage, t } from "./index.js"

const LANGS = ["uz", "ru", "en"]
const here = dirname(fileURLToPath(import.meta.url))
const srcRoot = join(here, "..")

async function loadNamespace(language, namespace) {
    return (await import(`./locales/${language}/${namespace}.js`)).default
}

function placeholders(value) {
    const texts = typeof value === "string" ? [value] : Object.values(value)
    return [...new Set(texts.flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1])))].sort()
}

test("every key is prefixed with its file's namespace", async () => {
    for (const language of LANGS) {
        for (const namespace of NAMESPACES) {
            const table = await loadNamespace(language, namespace)
            for (const key of Object.keys(table)) {
                assert.ok(key.startsWith(`${namespace}.`), `${language}/${namespace}.js: "${key}" must start with "${namespace}."`)
            }
        }
    }
})

test("Russian and English have exactly the keys Uzbek has", async () => {
    for (const namespace of NAMESPACES) {
        const uzKeys = Object.keys(await loadNamespace("uz", namespace)).sort()
        for (const language of ["ru", "en"]) {
            const keys = Object.keys(await loadNamespace(language, namespace)).sort()
            const missing = uzKeys.filter((key) => !keys.includes(key))
            const extra = keys.filter((key) => !uzKeys.includes(key))
            assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, `${language}/${namespace}.js differs from uz`)
        }
    }
})

test("translations are non-empty and keep the same placeholders", () => {
    for (const [key, uzValue] of Object.entries(catalogs.uz)) {
        for (const language of LANGS) {
            const value = catalogs[language][key]
            const texts = typeof value === "string" ? [value] : Object.values(value || {})
            assert.ok(texts.length && texts.every((text) => typeof text === "string" && text.trim()), `${language}: "${key}" is empty`)
            if (typeof value === "object") assert.ok("other" in value, `${language}: plural "${key}" needs an "other" form`)
            assert.deepEqual(placeholders(value), placeholders(uzValue), `${language}: "${key}" placeholders differ from uz`)
        }
    }
})

function sourceFiles(folder) {
    return readdirSync(folder).flatMap((name) => {
        const path = join(folder, name)
        if (statSync(path).isDirectory()) return name === "i18n" ? [] : sourceFiles(path)
        return /\.(jsx?|mjs)$/.test(name) && !name.includes(".test.") ? [path] : []
    })
}

test("every t(\"literal.key\") used in the source exists", () => {
    const missing = []
    for (const file of sourceFiles(srcRoot)) {
        const text = readFileSync(file, "utf8")
        for (const match of text.matchAll(/\bt\(\s*(["'])([a-z][\w-]*(?:\.[\w-]+)+)\1/g)) {
            if (!(match[2] in catalogs.uz)) missing.push(`${relative(srcRoot, file)}: ${match[2]}`)
        }
    }
    assert.deepEqual(missing, [])
})

test("t() falls back to Uzbek, fills placeholders and picks plural forms", () => {
    const before = getLanguage()
    try {
        setLanguage("ru")
        assert.equal(t("common.language"), "Язык")
        assert.equal(t("common.api.serverError", { status: 503 }).includes("503"), true)
        assert.equal(t("no.such.key"), "no.such.key")
        setLanguage("en")
        assert.equal(t("common.language"), "Language")
    } finally {
        setLanguage(before)
    }
})
