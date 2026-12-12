import { t } from "../i18n/index.js"

// Placeholder labels from older drafts and servers (machine values, not shown as text).
const UNRESOLVED_LABELS = new Set(["", "tanlangan joy", "tanlangan nuqta", "hudud (nomi aniqlanmadi)"])

export async function resolveLocationCoordinates(latitude, longitude, token = "", request, signal) {
    const lat = Number(latitude)
    const lon = Number(longitude)
    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 || lat > 90 ||
        lon < -180 || lon > 180
    ) {
        return { ok: false, msg: t("create.geo.badCoordinates") }
    }

    const result = await request(
        `/location-reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
        { token, ...(signal ? { signal } : {}) }
    )
    const location = String(result?.location || "").trim()
    if (!result?.ok || UNRESOLVED_LABELS.has(location.toLocaleLowerCase())) {
        return {
            ok: false,
            msg: result?.msg || t("create.geo.noPlaceName")
        }
    }
    return { ok: true, location }
}


export function getUsableLocationFallback(value) {
    const label = String(value || "").trim()
    if (/^(tanlangan joy|tanlangan nuqta|hudud(?: \(nomi aniqlanmadi\))?)$/i.test(label)) {
        return ""
    }
    return label
}
