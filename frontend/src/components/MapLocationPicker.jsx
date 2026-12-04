import { useEffect, useRef, useState } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import { api } from "../api"
import { resolveLocationCoordinates } from "./locationResolver"

const DEFAULT_CENTER = [41.2995, 69.2401]

export default function MapLocationPicker({ open, initialQuery = "", initialPosition = null, token = "", onClose, onConfirm }) {
    const mapContainerRef = useRef(null)
    const mapRef = useRef(null)
    const skipSearchRef = useRef(false)
    const [searchQuery, setSearchQuery] = useState(() => String(initialQuery || "").slice(0, 100))
    const [searchResult, setSearchResult] = useState({ query: "", results: [], status: "idle" })
    const [position, setPosition] = useState(null)
    const [address, setAddress] = useState("")
    const [addressError, setAddressError] = useState("")
    const [manualLocation, setManualLocation] = useState("")
    const [needsManualLocation, setNeedsManualLocation] = useState(false)
    const [locating, setLocating] = useState(false)
    const [resolving, setResolving] = useState(false)

    const visibleResults = searchResult.query === searchQuery ? searchResult.results : []
    const searchStatus = searchQuery.trim().length < 3
        ? "idle"
        : searchResult.query === searchQuery
            ? searchResult.status
            : "waiting"

    const initialLatitude = initialPosition?.latitude == null || initialPosition.latitude === ""
        ? null
        : Number.isFinite(Number(initialPosition.latitude)) ? Number(initialPosition.latitude) : null
    const initialLongitude = initialPosition?.longitude == null || initialPosition.longitude === ""
        ? null
        : Number.isFinite(Number(initialPosition.longitude)) ? Number(initialPosition.longitude) : null

    useEffect(() => {
        if (!open || !mapContainerRef.current) return undefined

        const hasInitialPosition = initialLatitude !== null && initialLongitude !== null
        const initialCenter = hasInitialPosition
            ? [initialLatitude, initialLongitude]
            : DEFAULT_CENTER
        const map = L.map(mapContainerRef.current, {
            zoomControl: false,
            scrollWheelZoom: true,
            doubleClickZoom: true,
            tap: true
        }).setView(initialCenter, hasInitialPosition ? 18 : 14)

        const tileUrl = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        L.tileLayer(tileUrl, {
            minZoom: 3,
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map)
        L.control.zoom({ position: "bottomright" }).addTo(map)

        mapRef.current = map
        const updateAddress = () => {
            const center = map.getCenter()
            const latitude = Number(center.lat.toFixed(6))
            const longitude = Number(center.lng.toFixed(6))
            setPosition({ latitude, longitude })
            // Do not reverse-geocode while the user is still moving the map.
            // The nearest readable place is resolved only when the form submits.
            setAddress("Pin ostidagi nuqta")
            setAddressError("")
        }

        const handleMapClick = (event) => {
            map.panTo(event.latlng, { animate: true, duration: 0.25 })
            if (map.getCenter().distanceTo(event.latlng) < 1) updateAddress()
        }

        map.on("moveend", updateAddress)
        map.on("click", handleMapClick)
        map.whenReady(() => {
            window.requestAnimationFrame(() => map.invalidateSize())
            updateAddress()
        })

        return () => {
            map.off("moveend", updateAddress)
            map.off("click", handleMapClick)
            map.remove()
            if (mapRef.current === map) mapRef.current = null
        }
    }, [open, initialLatitude, initialLongitude])

    useEffect(() => {
        if (skipSearchRef.current) {
            skipSearchRef.current = false
            return undefined
        }
        if (!open || searchQuery.trim().length < 3) return undefined

        const query = searchQuery.trim()
        const controller = new AbortController()
        const timer = window.setTimeout(async () => {
            setSearchResult({ query, results: [], status: "loading" })
            const result = await api(`/location-search?q=${encodeURIComponent(query)}`, {
                signal: controller.signal
            })
            if (controller.signal.aborted) return

            if (result?.ok && Array.isArray(result.results)) {
                setSearchResult({
                    query,
                    results: result.results.filter((item) => item?.label && Array.isArray(item.coordinates)),
                    status: result.results.length ? "ready" : "empty"
                })
            } else {
                setSearchResult({ query, results: [], status: "error" })
            }
        }, 180)

        return () => {
            window.clearTimeout(timer)
            controller.abort()
        }
    }, [open, searchQuery])

    useEffect(() => {
        if (!open) return undefined
        const handleKeyDown = (event) => {
            if (event.key === "Escape") onClose()
        }
        window.addEventListener("keydown", handleKeyDown)
        return () => window.removeEventListener("keydown", handleKeyDown)
    }, [open, onClose])

    const selectSearchResult = (result) => {
        const [longitude, latitude] = result.coordinates
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !mapRef.current) return
        skipSearchRef.current = true
        setSearchQuery(result.label)
        setSearchResult({ query: result.label, results: [], status: "idle" })
        mapRef.current.flyTo([latitude, longitude], 18, { duration: 0.8 })
    }

    const locateMe = () => {
        if (!navigator.geolocation) {
            setAddressError("Brauzeringiz joylashuvni aniqlashni qo‘llab-quvvatlamaydi.")
            return
        }
        setLocating(true)
        setAddressError("")
        navigator.geolocation.getCurrentPosition(
            (result) => {
                setLocating(false)
                mapRef.current?.flyTo([result.coords.latitude, result.coords.longitude], 18, { duration: 0.8 })
            },
            (error) => {
                setLocating(false)
                setAddressError({
                    1: "Joylashuv ruxsati berilmadi. Brauzer sozlamalaridan ruxsat bering.",
                    2: "Qurilma joylashuvni aniqlay olmadi.",
                    3: "Joylashuvni aniqlash vaqti tugadi."
                }[error.code] || "Joylashuvni aniqlashda xatolik yuz berdi.")
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
        )
    }

    const confirmSelection = async () => {
        if (!position || resolving) return

        const manual = manualLocation.trim()
        if (manual) {
            onConfirm({
                location: manual,
                latitude: position.latitude,
                longitude: position.longitude
            })
            return
        }

        setResolving(true)
        setAddressError("")
        setNeedsManualLocation(false)

        let resolvedLocation = ""
        const controller = new AbortController()
        const timeout = window.setTimeout(() => controller.abort(), 9000)
        try {
            const result = await resolveLocationCoordinates(
                position.latitude,
                position.longitude,
                token,
                api,
                controller.signal
            )
            if (result.ok) resolvedLocation = result.location
        } catch {
            // Reverse-geocoding is a convenience; it must never block choosing a valid map point.
        } finally {
            window.clearTimeout(timeout)
        }

        // Reuse an existing meaningful location label when available, but never
        // save a generic placeholder as if it were a real city or district.
        const fallbackLocation = String(initialQuery || "").trim()
        const isGenericLabel = /^(tanlangan joy|tanlangan nuqta|hudud(?: \(nomi aniqlanmadi\))?)$/i.test(fallbackLocation)
        const location = resolvedLocation || (!isGenericLabel ? fallbackLocation : "")

        setResolving(false)
        if (!location) {
            setAddress("Joy nomi aniqlanmadi")
            setAddressError("Avtomatik aniqlash ishlamadi. Shahar, tuman yoki bino nomini kiriting.")
            setNeedsManualLocation(true)
            return
        }

        onConfirm({
            location,
            latitude: position.latitude,
            longitude: position.longitude
        })
    }

    if (!open) return null

    return (
        <div className="fj-map-backdrop" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose()
        }}>
            <section className="fj-map-dialog" role="dialog" aria-modal="true" aria-labelledby="fj-map-title">
                <header className="fj-map-header">
                    <div className="fj-map-heading">
                        <span className="fj-map-kicker">FINJOB • MANZIL TANLASH</span>
                        <h2 id="fj-map-title">Xaritadan joy tanlang</h2>
                        <p>Xaritani suring — pin markazdagi aniq nuqtani ko‘rsatadi.</p>
                    </div>
                    <button type="button" className="fj-map-close" onClick={onClose} aria-label="Xaritani yopish">×</button>
                </header>

                <div className="fj-map-search-row">
                    <div className="fj-map-search-wrap">
                        <span className="fj-map-search-icon" aria-hidden="true">⌕</span>
                        <input
                            type="search"
                            maxLength={100}
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            placeholder="Manzil, ko‘cha, bino yoki joy nomini qidiring"
                            aria-label="Xaritadan manzil qidirish"
                            autoComplete="off"
                        />
                        {searchQuery && (
                            <button type="button" className="fj-map-search-clear" onClick={() => setSearchQuery("")} aria-label="Qidiruvni tozalash">×</button>
                        )}
                        {visibleResults.length > 0 && (
                            <div className="fj-map-search-results">
                                {visibleResults.map((item, index) => (
                                    <button type="button" key={`${item.label}-${index}`} onClick={() => selectSearchResult(item)}>
                                        <span className="fj-map-result-pin" aria-hidden="true">⌖</span>
                                        <span>
                                            <strong>{item.primary || item.label}</strong>
                                            {item.context && <small>{item.context}</small>}
                                        </span>
                                        {item.kind && <em>{item.kind}</em>}
                                    </button>
                                ))}
                                <div className="fj-map-search-attribution">Qidiruv: OpenStreetMap</div>
                            </div>
                        )}
                    </div>
                    <button type="button" className="fj-map-locate" onClick={locateMe} disabled={locating}>
                        <span aria-hidden="true">◎</span>{locating ? "Aniqlanmoqda…" : "Mening joylashuvim"}
                    </button>
                </div>

                <div className="fj-map-stage">
                    <div className="fj-map-canvas" ref={mapContainerRef} />
                    <div className="fj-map-center-pin" aria-hidden="true">
                        <span className="fj-map-pin-shadow" />
                        <span className="fj-map-pin-head"><span /></span>
                    </div>
                    <div className="fj-map-move-tip">Aniq joyni pin ostiga olib keling</div>
                    {searchStatus === "loading" && <div className="fj-map-search-loading">Xaritadan qidirilmoqda…</div>}
                    {searchStatus === "error" && <div className="fj-map-search-loading error">Qidiruv vaqtincha ishlamayapti</div>}
                </div>

                <footer className="fj-map-footer">
                    <div className="fj-map-address">
                        <span className="fj-map-address-icon" aria-hidden="true">⌖</span>
                        <div>
                            <strong>{address || "Nuqta tanlanmagan"}</strong>
                            <small>{addressError || "Tanlangan nuqtaga eng yaqin joy nomi shu yerda ko‘rinadi."}</small>
                            {needsManualLocation && (
                                <input
                                    className="fj-map-manual-location"
                                    type="text"
                                    maxLength={160}
                                    value={manualLocation}
                                    onChange={(event) => setManualLocation(event.target.value)}
                                    placeholder="Masalan: Yunusobod, Toshkent"
                                    aria-label="Shahar, tuman yoki bino nomi"
                                    autoComplete="address-level2"
                                />
                            )}
                        </div>
                    </div>
                    <div className="fj-map-footer-actions">
                        <button type="button" className="fj-map-cancel" onClick={onClose}>Bekor qilish</button>
                        <button type="button" className="fj-map-confirm" onClick={confirmSelection} disabled={!position || resolving || (needsManualLocation && !manualLocation.trim())}>
                            {resolving ? "Joy nomi aniqlanmoqda…" : "Shu joyni tanlash"} <span aria-hidden="true">→</span>
                        </button>
                    </div>
                </footer>
            </section>
        </div>
    )
}
