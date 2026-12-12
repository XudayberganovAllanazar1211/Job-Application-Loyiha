import test from "node:test"
import assert from "node:assert/strict"
import { getUsableLocationFallback, resolveLocationCoordinates } from "./locationResolver.js"
import { getLanguage, setLanguage } from "../i18n/index.js"

test("resolves a coordinate pair and forwards the auth token", async () => {
    let called
    const result = await resolveLocationCoordinates(41.2995, 69.2401, "test-token", async (path, options) => {
        called = { path, options }
        return { ok: true, location: "Magic City, Toshkent" }
    })

    assert.deepEqual(result, { ok: true, location: "Magic City, Toshkent" })
    assert.equal(called.path, "/location-reverse?lat=41.2995&lon=69.2401")
    assert.deepEqual(called.options, { token: "test-token" })
})

test("rejects generic placeholder labels", async () => {
    for (const location of ["Tanlangan joy", "Tanlangan nuqta", "Hudud (nomi aniqlanmadi)", ""]) {
        const result = await resolveLocationCoordinates(41.3, 69.2, "", async () => ({ ok: true, location }))
        assert.equal(result.ok, false)
        assert.match(result.msg, /joy nomini|Yaqin atrofdagi/i)
    }
})

test("rejects invalid coordinates without making a request", async () => {
    let called = false
    const result = await resolveLocationCoordinates(91, 69.2, "", async () => {
        called = true
        return { ok: true, location: "Never called" }
    })
    assert.equal(result.ok, false)
    assert.equal(called, false)
})

test("own messages follow the interface language, server messages are kept as they are", async () => {
    const before = getLanguage()
    try {
        setLanguage("uz")
        assert.match((await resolveLocationCoordinates(91, 69.2, "", async () => ({}))).msg, /nuqta noto‘g‘ri/)
        setLanguage("ru")
        assert.match((await resolveLocationCoordinates(91, 69.2, "", async () => ({}))).msg, /точка на карте/)
        setLanguage("en")
        const fallback = await resolveLocationCoordinates(41.3, 69.2, "", async () => ({ ok: true, location: "" }))
        assert.match(fallback.msg, /place name/)
        const fromServer = await resolveLocationCoordinates(41.3, 69.2, "", async () => ({ ok: false, msg: "Server text" }))
        assert.equal(fromServer.msg, "Server text")
    } finally {
        setLanguage(before)
    }
})


test("does not accept generic map placeholders as a location fallback", () => {
    for (const label of ["", "Tanlangan joy", "Tanlangan nuqta", "Hudud (nomi aniqlanmadi)"]) {
        assert.equal(getUsableLocationFallback(label), "")
    }
    assert.equal(getUsableLocationFallback("Yunusobod, Toshkent"), "Yunusobod, Toshkent")
})
