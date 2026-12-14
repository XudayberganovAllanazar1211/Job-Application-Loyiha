import { JobCardImage } from "../components/JobImages"
import DeadlineChip from "../components/DeadlineChip"
import Icon from "../components/Icon"
import { formatMoney, formatPrice, formatTimeAgo, jobServices, statusLabel } from "./jobFormat"
import { t } from "../i18n/index.js"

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
    // In the list layout the badges sit above the text: on phones the picture there is a
    // small thumbnail with no room for them.
    const inList = layout === "list"
    const hasBadges = matchedSkills?.length > 0 || isMine || status !== "active"
    const badges = (
        <div className="jc-badges">
            {matchedSkills?.length > 0 && <span className="jc-badge match"><Icon name="star" size={11} filled />{t("jobs.card.match")}</span>}
            {isMine && <span className="jc-badge mine">{t("jobs.card.mine")}</span>}
            {status !== "active" && <span className={`jc-badge status-${status}`}>{statusLabel(status)}</span>}
        </div>
    )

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
            aria-label={interactive ? t("jobs.card.open", { title: job.title || t("jobs.card.job") }) : undefined}
        >
            <div className="jc-media">
                {hasImage ? <JobCardImage job={job} /> : (
                    <div className="jc-placeholder" aria-hidden="true">
                        <span>{(services[0] || job.title || "F").trim().charAt(0).toUpperCase()}</span>
                    </div>
                )}
                {!inList && badges}
                {!preview && onToggleSave && (
                    <button
                        type="button"
                        className={`jc-save ${saved ? "saved" : ""}`}
                        aria-pressed={saved}
                        aria-label={saved ? t("jobs.card.unsave") : t("jobs.card.save")}
                        title={saved ? t("jobs.card.savedTitle") : t("jobs.card.saveTitle")}
                        onClick={(event) => {
                            event.stopPropagation()
                            onToggleSave(job.id)
                        }}
                    >
                        <Icon name="star" size={17} filled={saved} />
                    </button>
                )}
            </div>

            <div className="jc-body">
                {inList && hasBadges && badges}
                {services.length > 0 && (
                    <div className="jc-tags">
                        {services.slice(0, 2).map((name) => <span key={name}>{name}</span>)}
                        {services.length > 2 && <span>+{services.length - 2}</span>}
                    </div>
                )}
                <h3 className="jc-title">{job.title || t("jobs.card.titlePlaceholder")}</h3>
                <p className="jc-desc">{job.description || t("jobs.noDescription")}</p>
                <div className="jc-meta">
                    {job.location && <span title={t("jobs.card.locationTitle")}><Icon name="pin" size={13} />{job.location}</span>}
                    {Number.isFinite(nearbyDistance) && (
                        <span title={t("jobs.card.distanceTitle")}>
                            <Icon name="arrowRight" size={13} />{nearbyDistance < 1
                                ? t("jobs.card.meters", { value: Math.round(nearbyDistance * 1000) })
                                : t("jobs.card.kilometers", { value: formatPrice(nearbyDistance.toFixed(1)) })}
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
                            {t("jobs.card.showOnMap")}<Icon name="external" size={12} />
                        </a>
                    )}
                    <span title={job.created_at || ""}><Icon name="clock" size={13} />{preview ? t("jobs.time.justNow") : formatTimeAgo(job.created_at)}</span>
                    {!preview && status === "active" && <span><Icon name="chat" size={13} />{proposals ? t("jobs.proposalCount", { count: proposals }) : t("jobs.card.noProposals")}</span>}
                </div>
                {matchedSkills?.length > 0 && <div className="jc-match">{t("jobs.card.matched", { skills: matchedSkills.join(", ") })}</div>}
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
                        {t("jobs.actions.sendProposal")}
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
                        <Icon name="flag" size={14} />{t("jobs.actions.report")}
                    </button>
                )}
            </div>
        </article>
    )
}
