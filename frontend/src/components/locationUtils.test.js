import test from "node:test"
import assert from "node:assert/strict"
import { LOCATION_REGIONS, LOCATIONS, locationTerms, matchesLocationQuery, normalizeLocation } from "./locationUtils.js"

test("Uzbekistan location dataset includes fourteen top-level regions", () => {
    assert.equal(LOCATION_REGIONS.length, 14)
    assert.equal(new Set(LOCATION_REGIONS.map((region) => normalizeLocation(region.name))).size, 14)
})

test("location normalization handles apostrophes, accents and case", () => {
    assert.equal(normalizeLocation("  QO‘QON  "), "qoqon")
    assert.equal(normalizeLocation("Farg‘ona"), "fargona")
})

test("city aliases match Uzbek, English and Cyrillic spellings", () => {
    assert.ok(locationTerms("Urgench").includes("urganch"))
    assert.ok(matchesLocationQuery("Urganch, Xorazm viloyati", "Urgench"))
    assert.ok(matchesLocationQuery("Toshkent shahri", "Ташкент"))
    assert.ok(matchesLocationQuery("Samarqand, Samarqand viloyati", "Samarkand"))
})

test("unknown manually entered districts remain searchable as literal text", () => {
    assert.deepEqual(locationTerms("Qo‘shko‘pir"), ["qoshkopir"])
    assert.ok(matchesLocationQuery("Qo‘shko‘pir tumani, Xorazm", "Qo‘shko‘pir"))
})

test("combined city and district filters require every part to match", () => {
    assert.ok(matchesLocationQuery("Yashnobod tumani, Toshkent shahri", "Toshkent, Yashnobod"))
    assert.ok(matchesLocationQuery("Urganch, Xorazm viloyati", "Urgench, Khorezm"))
    assert.equal(matchesLocationQuery("Urganch, Xorazm viloyati", "Urgench, Andijon"), false)
})

test("static suggestion names are unique after normalization", () => {
    const names = LOCATIONS.map((location) => normalizeLocation(location.name))
    assert.equal(new Set(names).size, names.length)
})
