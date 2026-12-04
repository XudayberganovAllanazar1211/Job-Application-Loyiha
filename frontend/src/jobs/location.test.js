import test from "node:test"
import assert from "node:assert/strict"
import { distanceKm, isWithinRadius } from "./location.js"

test("distance is zero for the same point", () => {
    assert.equal(distanceKm(
        { latitude: 41.2995, longitude: 69.2401 },
        { latitude: 41.2995, longitude: 69.2401 }
    ), 0)
})

test("distance uses the great-circle distance in kilometres", () => {
    const distance = distanceKm(
        { latitude: 0, longitude: 0 },
        { latitude: 1, longitude: 0 }
    )
    assert.ok(Math.abs(distance - 111.195) < 0.02)
})

test("distance accepts job API coordinate field names", () => {
    const distance = distanceKm(
        { location_latitude: "41.2995", location_longitude: "69.2401" },
        { latitude: 41.2995, longitude: 69.2401 }
    )
    assert.equal(distance, 0)
})

test("missing, malformed and out-of-range coordinates are rejected", () => {
    assert.equal(distanceKm(null, { latitude: 0, longitude: 0 }), null)
    assert.equal(distanceKm({ latitude: 0 }, { latitude: 0, longitude: 0 }), null)
    assert.equal(distanceKm({ latitude: 91, longitude: 0 }, { latitude: 0, longitude: 0 }), null)
    assert.equal(distanceKm({ latitude: 0, longitude: 181 }, { latitude: 0, longitude: 0 }), null)
    assert.equal(distanceKm({ latitude: "nope", longitude: 0 }, { latitude: 0, longitude: 0 }), null)
    assert.equal(distanceKm({ latitude: "", longitude: 0 }, { latitude: 0, longitude: 0 }), null)
})

test("radius includes the boundary and excludes farther or unlocated jobs", () => {
    const center = { latitude: 0, longitude: 0 }
    const oneDegree = { latitude: 1, longitude: 0 }
    assert.equal(isWithinRadius(oneDegree, center, 112), true)
    assert.equal(isWithinRadius(oneDegree, center, 100), false)
    assert.equal(isWithinRadius({ location: "Remote" }, center, 100), false)
    assert.equal(isWithinRadius(oneDegree, center, -1), false)
})
