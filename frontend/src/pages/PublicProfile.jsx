import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import { getLanguage, getLocale, t } from "../i18n/index.js"

export default function PublicProfile() {
    const { username } = useParams()
    const navigate = useNavigate()
    const [profile, setProfile] = useState(null)
    const [loading, setLoading] = useState(true)
    const [notice, setNotice] = useState("")
    const [favorited, setFavorited] = useState(false)

    useEffect(() => {
        const load = async () => {
            setLoading(true)
            const result = await api(`/profiles/${encodeURIComponent(username || "")}`, {
                token: localStorage.getItem("token") || ""
            })
            if (result?.id) {
                setProfile(result)
                const favorites = await api("/favorites?target_type=user", { token: localStorage.getItem("token") || "" })
                setFavorited(Array.isArray(favorites) && favorites.some((item) => Number(item.target_id) === Number(result.id)))
            } else setNotice(result?.msg || t("profile.public.loadFailed"))
            setLoading(false)
        }
        load()
    }, [username])

    const skills = Array.isArray(profile?.skills)
        ? profile.skills
        : String(profile?.skills || "").split(",").map((item) => item.trim()).filter(Boolean)

    const fullName = `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || profile?.username || t("profile.userFallback")
    const initials = fullName
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "U"

    const avatarSrc = profile?.avatar_url
        ? (import.meta.env.VITE_API_URL || "http://localhost:5000") + profile.avatar_url
        : ""

    // "3 oy" for the stat card; with ago = true "3 oy oldin" for the "joined" row.
    const getMembershipDuration = (dateString, ago = false) => {
        if (!dateString) return ago ? t("profile.membership.recently") : t("profile.membership.new")

        const createdDate = new Date(dateString)
        if (Number.isNaN(createdDate.getTime())) return ago ? t("profile.membership.recently") : t("profile.membership.new")

        const diffDays = Math.max(1, Math.ceil(Math.abs(new Date() - createdDate) / (1000 * 60 * 60 * 24)))
        if (diffDays < 30) return ago ? t("profile.membership.daysAgo", { count: diffDays }) : t("profile.membership.days", { count: diffDays })

        const diffMonths = Math.floor(diffDays / 30)
        if (diffMonths < 12) return ago ? t("profile.membership.monthsAgo", { count: diffMonths }) : t("profile.membership.months", { count: diffMonths })

        const diffYears = Number((diffDays / 365).toFixed(1))
        const years = getLanguage() === "uz"
            ? diffYears.toFixed(1)
            : diffYears.toLocaleString(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
        return ago ? t("profile.membership.yearsAgo", { count: diffYears, years }) : t("profile.membership.years", { count: diffYears, years })
    }

    const isAdmin = profile?.role === "admin"
    const roleLabel = isAdmin ? t("profile.role.admin") : t("profile.role.user")

    return (
        <>
            <AppLayout
                title={t("profile.title")}
                subtitle={t("profile.public.subtitle")}
            >
                {loading ? (
                    <div className="empty-state">{t("profile.loading")}</div>
                ) : notice ? (
                    <div className="empty-state">
                        <strong>{notice}</strong>
                        <button className="btn btn-secondary" onClick={() => navigate(-1)}>{t("profile.back")}</button>
                    </div>
                ) : (
                    <div className="profile-page">
                        <section className="profile-hero card">
                            <div className="profile-identity">
                                <div className="profile-avatar-wrap public-profile-avatar-wrap">
                                    <div className="profile-avatar">
                                        {avatarSrc ? <img src={avatarSrc} alt={t("profile.avatar.alt")} /> : initials}
                                    </div>
                                </div>
                                <div className="profile-identity-text">
                                    <div className="profile-name-row">
                                        <h2>{fullName}</h2>
                                        <span className="profile-role">{roleLabel}</span>
                                    </div>
                                    <p>@{profile.username || t("profile.usernameFallback")}</p>
                                    {/* The server only sends the e-mail to the owner and to admins. */}
                                    {profile.email && <span>{profile.email}</span>}
                                </div>
                            </div>

                            <div className="profile-hero-actions">
                                <span className="profile-status">{t("profile.viewOnly")}</span>
                                <button
                                    className="btn btn-secondary"
                                    type="button"
                                    onClick={async () => {
                                        const result = await api("/favorites", {
                                            method: favorited ? "DELETE" : "POST",
                                            token: localStorage.getItem("token") || "",
                                            body: { target_type: "user", target_id: profile.id }
                                        })
                                        if (result?.ok) setFavorited((value) => !value)
                                        else setNotice(result?.msg || t("profile.public.favoriteFailed"))
                                    }}
                                >
                                    <Icon name="star" size={15} filled={favorited} />
                                    {favorited ? t("profile.public.saved") : t("profile.public.save")}
                                </button>
                            </div>
                        </section>

                        <section className="profile-stat-grid">
                            <div className="profile-stat card">
                                <span className="profile-stat-icon" aria-hidden="true"><Icon name="briefcase" size={17} /></span>
                                <div>
                                    <div className="stat-label">{t("profile.stats.posted")}</div>
                                    <div className="stat-value">{profile.created_jobs_count}</div>
                                </div>
                            </div>
                            <div className="profile-stat card">
                                <span className="profile-stat-icon" aria-hidden="true"><Icon name="check" size={17} /></span>
                                <div>
                                    <div className="stat-label">{t("profile.stats.completed")}</div>
                                    <div className="stat-value">{profile.completed_jobs_count}</div>
                                </div>
                            </div>
                            <div className="profile-stat card">
                                <span className="profile-stat-icon" aria-hidden="true"><Icon name="star" size={17} /></span>
                                <div>
                                    <div className="stat-label">{t("profile.stats.rating")}</div>
                                    <div className="stat-value">{Number(profile.avg_rating || 0).toFixed(1)}</div>
                                </div>
                            </div>
                            <div className="profile-stat card">
                                <span className="profile-stat-icon" aria-hidden="true"><Icon name="trophy" size={17} /></span>
                                <div>
                                    <div className="stat-label">{t("profile.stats.successRate")}</div>
                                    <div className="stat-value profile-stat-small">{Number(profile.success_rate || 0).toFixed(0)}%</div>
                                </div>
                            </div>
                            <div className="profile-stat card">
                                <span className="profile-stat-icon" aria-hidden="true"><Icon name="clock" size={17} /></span>
                                <div>
                                    <div className="stat-label">{t("profile.stats.onFinJob")}</div>
                                    <div className="stat-value profile-stat-small">{getMembershipDuration(profile.created_at)}</div>
                                </div>
                            </div>
                        </section>

                        <div className="profile-content-grid">
                            <section className="card">
                                <div className="profile-section-head">
                                    <div>
                                        <h3 className="section-title">{t("profile.info.title")}</h3>
                                    </div>
                                    <span className="profile-status">{t("profile.viewOnly")}</span>
                                </div>

                                <div className="form">
                                    <div className="form-row">
                                        <div>
                                            <label className="helper profile-label">{t("profile.info.firstName")}</label>
                                            <input className="input" value={profile.first_name || ""} readOnly />
                                        </div>
                                        <div>
                                            <label className="helper profile-label">{t("profile.info.lastName")}</label>
                                            <input className="input" value={profile.last_name || ""} readOnly />
                                        </div>
                                    </div>

                                    <div className="form-row">
                                        <div>
                                            <label className="helper profile-label">{t("profile.info.birthday")}</label>
                                            <input className="input" type="date" value={profile.birthday || ""} readOnly />
                                        </div>
                                        <div>
                                            <label className="helper profile-label">{t("profile.info.username")}</label>
                                            <input className="input" value={profile.username || ""} readOnly />
                                        </div>
                                    </div>

                                    {profile.email && (
                                        <div>
                                            <label className="helper profile-label">{t("profile.info.email")}</label>
                                            <input className="input" type="email" value={profile.email} readOnly />
                                        </div>
                                    )}

                                    <div>
                                        <label className="helper profile-label">{t("profile.public.about")}</label>
                                        <textarea
                                            className="textarea"
                                            value={profile.bio || t("profile.public.noBio")}
                                            readOnly
                                        />
                                    </div>
                                </div>
                            </section>

                            <div className="profile-side">
                                <section className="card">
                                    <div className="profile-section-head">
                                        <div>
                                            <h3 className="section-title">{t("profile.skills.title")}</h3>
                                        </div>
                                        <span className="profile-count">{skills.length}</span>
                                    </div>

                                    {skills.length > 0 ? (
                                        <div className="profile-skills">
                                            {skills.map((skill, index) => (
                                                <span key={index} className="profile-skill">{skill}</span>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="profile-empty">
                                            <strong>{t("profile.skills.empty")}</strong>
                                            <span>{t("profile.public.noSkills")}</span>
                                        </div>
                                    )}
                                </section>

                                <section className="card profile-info-card">
                                    <h3 className="section-title">{t("profile.account.eyebrow")}</h3>
                                    <div className="profile-info-row">
                                        <span>{t("profile.account.status")}</span>
                                        <strong><i className="profile-online-dot" /> {t("profile.account.active")}</strong>
                                    </div>
                                    <div className="profile-info-row">
                                        <span>{t("profile.account.joined")}</span>
                                        <strong>{getMembershipDuration(profile.created_at, true)}</strong>
                                    </div>
                                    <div className="profile-info-row">
                                        <span>{t("profile.account.type")}</span>
                                        <strong>{isAdmin ? t("profile.account.admin") : t("profile.account.standard")}</strong>
                                    </div>
                                </section>
                            </div>
                        </div>

                    <section className="card" style={{ marginTop: 18 }}>
                        <div className="profile-section-head">
                            <div>
                                <h3 className="section-title">{t("profile.portfolio.title")}</h3>
                            </div>
                            <span className="profile-count">{Array.isArray(profile.portfolio) ? profile.portfolio.length : 0}</span>
                        </div>
                        {Array.isArray(profile.portfolio) && profile.portfolio.length > 0 ? (
                            <div style={{ display: "grid", gap: 10 }}>
                                {profile.portfolio.map((item) => (
                                    <article key={item.id} className="card" style={{ margin: 0 }}>
                                        <strong>{item.title}</strong>
                                        {item.description && <p style={{ margin: "6px 0 0" }}>{item.description}</p>}
                                        {item.image_url && (
                                            <img
                                                src={(import.meta.env.VITE_API_URL || "http://localhost:5000") + item.image_url}
                                                alt={item.title}
                                                style={{ display: "block", width: "100%", maxWidth: 420, maxHeight: 240, objectFit: "cover", borderRadius: 14, marginTop: 10 }}
                                            />
                                        )}
                                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
                                            {item.url && (
                                                <a href={item.url} target="_blank" rel="noreferrer">
                                                    {t("profile.portfolio.viewProject")}<Icon name="external" size={13} />
                                                </a>
                                            )}
                                            {item.file_url && (
                                                <a href={(import.meta.env.VITE_API_URL || "http://localhost:5000") + item.file_url} target="_blank" rel="noreferrer">
                                                    {item.file_name || t("profile.portfolio.openFile")}<Icon name="external" size={13} />
                                                </a>
                                            )}
                                        </div>
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <div className="profile-empty">
                                <strong>{t("profile.portfolio.empty")}</strong>
                                <span>{t("profile.public.noPortfolio")}</span>
                            </div>
                        )}
                    </section>
                    </div>
                )}
            </AppLayout>
        </>
    )
}
