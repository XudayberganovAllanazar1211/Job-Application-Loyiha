import { JobCardImage } from "../components/JobImages"
import DeadlineChip from "../components/DeadlineChip"
import { formatMoney, formatTimeAgo, jobServices, statusLabel } from "./jobFormat"

// One job in the list (also used as the live preview on the create page).
export default function JobCard({
    job,
    serviceMap,
    layout = "grid",
    selected = false,
    saved = false,
    isMine = false,
    canPropose = false,
    matchedSkills = null,
    nearbyDistance = null,
    preview = false,
    onSelect,
    onToggleSave,
    onPropose,
    onReport,
    reportOpen = false
}) {
    const services = jobServices(job, serviceMap)
    const status = String(job.status || "active").toLowerCase()
    const proposals = Number(job.proposal_count || 0)
    const hasImage = Boolean(job.image_url || job.images?.length)
    const latitude = Number(job.location_latitude)
    const longitude = Number(job.location_longitude)
    const hasCoordinates =
        job.location_latitude != null && job.location_longitude != null &&
        Number.isFinite(latitude) && Number.isFinite(longitude) &&
        latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
    const mapUrl = hasCoordinates
        ? `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`
        : ""
    const interactive = !preview && typeof onSelect === "function"

    return (
        <article
            className={`jc jc-${layout} ${selected ? "selected" : ""} ${hasImage ? "" : "no-image"} ${preview ? "preview" : ""}`}
            onClick={interactive ? () => onSelect(job) : undefined}
            onKeyDown={interactive ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault()
                    onSelect(job)
                }
            } : undefined}
            tabIndex={interactive ? 0 : undefined}
            role={interactive ? "button" : undefined}
            aria-pressed={interactive ? selected : undefined}
            aria-label={interactive ? `${job.title || "Ish"} — batafsil` : undefined}
        >
            <div className="jc-media">
                {hasImage ? <JobCardImage job={job} /> : (
                    <div className="jc-placeholder" aria-hidden="true">
                        <span>{(services[0] || job.title || "F").trim().charAt(0).toUpperCase()}</span>
                    </div>
                )}
                <div className="jc-badges">
                    {matchedSkills?.length > 0 && <span className="jc-badge match">★ Sizga mos</span>}
                    {isMine && <span className="jc-badge mine">Sizning e’loningiz</span>}
                    {status !== "active" && <span className={`jc-badge status-${status}`}>{statusLabel(status)}</span>}
                </div>
                {!preview && onToggleSave && (
                    <button
                        type="button"
                        className={`jc-save ${saved ? "saved" : ""}`}
                        aria-pressed={saved}
                        aria-label={saved ? "Saqlanganlardan olib tashlash" : "Ishni saqlash"}
                        title={saved ? "Saqlangan" : "Saqlash"}
                        onClick={(event) => {
                            event.stopPropagation()
                            onToggleSave(job.id)
                        }}
                    >
                        {saved ? "★" : "☆"}
                    </button>
                )}
            </div>

            <div className="jc-body">
                {services.length > 0 && (
                    <div className="jc-tags">
                        {services.slice(0, 2).map((name) => <span key={name}>{name}</span>)}
                        {services.length > 2 && <span>+{services.length - 2}</span>}
                    </div>
                )}
                <h3 className="jc-title">{job.title || "Sarlavha"}</h3>
                <p className="jc-desc">{job.description || "Tavsif kiritilmagan"}</p>
                <div className="jc-meta">
                    {job.location && <span title="Manzil">📍 {job.location}</span>}
                    {Number.isFinite(nearbyDistance) && (
                        <span title="Sizning joylashuvingizdan to‘g‘ri chiziq bo‘yicha masofa">
                            ↗ {nearbyDistance < 1 ? `${Math.round(nearbyDistance * 1000)} m` : `${nearbyDistance.toFixed(1)} km`}
                        </span>
                    )}
                    {mapUrl && (
                        <a
                            className="jc-map-link"
                            href={mapUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(event) => event.stopPropagation()}
                        >
                            Xaritada ko‘rish ↗
                        </a>
                    )}
                    <span title={job.created_at || ""}>🕒 {preview ? "Hozirgina" : formatTimeAgo(job.created_at)}</span>
                    {!preview && status === "active" && <span>💬 {proposals ? `${proposals} ta taklif` : "Taklif yo‘q"}</span>}
                </div>
                {matchedSkills?.length > 0 && <div className="jc-match">Mos: {matchedSkills.join(", ")}</div>}
            </div>

            <div className="jc-foot">
                <div className="jc-price">
                    <strong>{formatMoney(job.price, job.currency)}</strong>
                    <DeadlineChip deadline={job.deadline} />
                </div>
                {canPropose && !preview && onPropose && (
                    <button
                        type="button"
                        className="btn btn-primary jc-cta"
                        onClick={(event) => {
                            event.stopPropagation()
                            onPropose(job)
                        }}
                    >
                        Taklif berish
                    </button>
                )}
                {!preview && onReport && (
                    <button
                        type="button"
                        className={`btn btn-secondary jc-report ${reportOpen ? "active" : ""}`}
                        aria-expanded={reportOpen}
                        onClick={(event) => {
                            event.stopPropagation()
                            onReport(job)
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                    >
                        ⚑ Shikoyat
                    </button>
                )}
            </div>
        </article>
    )
}
