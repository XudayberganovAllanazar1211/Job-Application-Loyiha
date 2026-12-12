import test from "node:test"
import assert from "node:assert/strict"
import { LOCATION_REGIONS, LOCATIONS, locationKindLabel, locationTerms, matchesLocationQuery, normalizeLocation, parsePhotonLocationResults, searchLocalLocations } from "./locationUtils.js"
import { getLanguage, setLanguage } from "../i18n/index.js"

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
    assert.ok(locationTerms("Qo‘shko‘pir").includes("qoshkopir"))
    assert.ok(matchesLocationQuery("Qo‘shko‘pir tumani, Xorazm", "Qo‘shko‘pir"))
})

test("combined city and district filters require every part to match", () => {
    assert.ok(matchesLocationQuery("Yashnobod tumani, Toshkent shahri", "Toshkent, Yashnobod"))
    assert.ok(matchesLocationQuery("Urganch, Xorazm viloyati", "Urgench, Khorezm"))
    assert.equal(matchesLocationQuery("Urganch, Xorazm viloyati", "Urgench, Andijon"), false)
})

test("offline index contains Uzbekistan regions, cities and a broad district list", () => {
    const districts = LOCATIONS.filter((item) => item.kind === "Tuman")
    const cities = LOCATIONS.filter((item) => item.kind === "Shahar")
    assert.equal(LOCATION_REGIONS.length, 14)
    assert.ok(districts.length >= 177, `Expected at least 177 districts, got ${districts.length}`)
    assert.ok(cities.length >= 25, `Expected at least 25 city options, got ${cities.length}`)
})

test("common districts are available instantly without network lookup", () => {
    assert.equal(searchLocalLocations("Chust")[0]?.primary, "Chust tumani")
    assert.ok(searchLocalLocations("Yunusobod").some((item) => item.primary === "Yunusobod tumani"))
    assert.ok(searchLocalLocations("Urgut").some((item) => item.primary === "Urgut tumani"))
    assert.ok(searchLocalLocations("Qo‘shko‘pir").some((item) => item.primary === "Qo‘shko‘pir tumani"))
})

test("city names, alternate spellings and Cyrillic queries resolve locally", () => {
    assert.ok(searchLocalLocations("Kokand").some((item) => item.primary === "Qo‘qon shahri"))
    assert.ok(searchLocalLocations("Gazgan").some((item) => item.primary === "G‘ozg‘on shahri"))
    assert.ok(searchLocalLocations("Чуст").some((item) => item.primary === "Chust tumani"))
    assert.ok(searchLocalLocations("Shayxontohur").some((item) => item.primary === "Shayxontohur tumani"))
})

test("the first offline options prioritize Tashkent and major regions", () => {
    const first = searchLocalLocations("", "", 5)
    assert.equal(first[0]?.primary, "Toshkent shahri")
    assert.equal(first[1]?.primary, "Toshkent viloyati")
})

test("region selection narrows local suggestions to the selected region", () => {
    const items = searchLocalLocations("", "Toshkent shahri", 30)
    assert.ok(items.length >= 13)
    assert.ok(items.every((item) => item.region === "Toshkent shahri"))
    assert.ok(items.some((item) => item.primary === "Chilonzor tumani"))
})

test("combined region and district text is searchable in local suggestions", () => {
    assert.ok(searchLocalLocations("Toshkent Yunusobod").some((item) => item.primary === "Yunusobod tumani"))
    assert.ok(searchLocalLocations("Tashkent Yunusabad").some((item) => item.primary === "Yunusobod tumani"))
    assert.ok(searchLocalLocations("Namangan Chust").some((item) => item.primary === "Chust tumani"))
    assert.ok(searchLocalLocations("Namangan Davlatobod").some((item) => item.primary === "Davlatobod tumani"))
    assert.ok(searchLocalLocations("Namangan Yangi Namangan").some((item) => item.primary === "Yangi Namangan tumani"))
})

test("static suggestion names are unique after normalization", () => {
    const names = LOCATIONS.map((location) => normalizeLocation(location.name))
    assert.equal(new Set(names).size, names.length)
})

test("Photon building results retain street, district, postcode and valid coordinates", () => {
    const results = parsePhotonLocationResults({ features: [{
        properties: { name:"Business Center", street:"Amir Temur ko‘chasi", housenumber:"15", neighbourhood:"Yunusobod", city_district:"Yunusobod", postcode:"100000", city:"Toshkent", type:"house", osm_key:"building" },
        geometry: { coordinates:[69.25, 41.31] }
    }] })
    assert.equal(results.length, 1)
    assert.equal(results[0].primary, "Business Center")
    assert.equal(results[0].kind, "Bino / manzil")
    assert.ok(results[0].context.includes("Amir Temur ko‘chasi 15"))
    assert.ok(results[0].context.includes("Yunusobod"))
    assert.ok(results[0].context.includes("100000"))
    assert.deepEqual(results[0].coordinates, [69.25, 41.31])
})

test("Photon parser ignores malformed features and deduplicates repeated labels", () => {
    const feature = { properties:{ name:"Nukus", type:"city" }, geometry:{ coordinates:[59.6, 42.4] } }
    const results = parsePhotonLocationResults({ features:[null, {}, feature, feature] })
    assert.equal(results.length, 1)
    assert.equal(results[0].kind, "Shahar")
})

test("Photon parser rejects invalid coordinates without discarding a named result", () => {
    const results = parsePhotonLocationResults({ features:[{ properties:{ name:"Test place", osm_key:"amenity" }, geometry:{ coordinates:[999, 999] } }] })
    assert.equal(results.length, 1)
    assert.equal(results[0].kind, "Mo‘ljal")
    assert.equal(results[0].coordinates, null)
})

test("kind labels are translated for display while kind values and place names stay Uzbek", () => {
    const before = getLanguage()
    try {
        setLanguage("uz")
        assert.equal(locationKindLabel("Tuman"), "Tuman")
        setLanguage("ru")
        assert.equal(locationKindLabel("Viloyat"), "Область")
        setLanguage("en")
        assert.equal(locationKindLabel("Bino / manzil"), "Building / address")
        assert.equal(locationKindLabel("Already translated"), "Already translated")
        assert.equal(searchLocalLocations("Chust")[0]?.primary, "Chust tumani")
        assert.equal(searchLocalLocations("Chust")[0]?.kind, "Tuman")
    } finally {
        setLanguage(before)
    }
})