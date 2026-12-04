function coordinates(point) {
    if (!point || typeof point !== "object") return null
    const rawLatitude = point.latitude ?? point.location_latitude
    const rawLongitude = point.longitude ?? point.location_longitude
    if (
        rawLatitude == null || String(rawLatitude).trim() === "" ||
        rawLongitude == null || String(rawLongitude).trim() === ""
    ) return null
    const latitude = Number(rawLatitude)
    const longitude = Number(rawLongitude)
    if (
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
    ) return null
    return { latitude, longitude }
}

export function distanceKm(first, second) {
    const a = coordinates(first)
    const b = coordinates(second)
    if (!a || !b) return null

    const radians = (degrees) => degrees * Math.PI / 180
    const latitudeDelta = radians(b.latitude - a.latitude)
    const longitudeDelta = radians(b.longitude - a.longitude)
    const haversine =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) *
        Math.sin(longitudeDelta / 2) ** 2
    const safeHaversine = Math.min(1, Math.max(0, haversine))
    return 6371.0088 * 2 * Math.asin(Math.sqrt(safeHaversine))
}

export function isWithinRadius(point, center, radiusKm) {
    const radius = Number(radiusKm)
    if (!Number.isFinite(radius) || radius < 0) return false
    const distance = distanceKm(point, center)
    return distance !== null && distance <= radius
}
