import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { formatListTime, getAvatarSrc, getInitials, messagePreview } from "./chatUtils"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")

const STATUS_LABELS = {
    payment_pending: "To‘lov kutilmoqda",
    accepted: "Jarayonda",
    pending_finish: "Tasdiqlash kutilmoqda",
    finished: "Yakunlangan"
}

export function Avatar({ url, name, online = false, size = "md" }) {
    // Falls back to initials when there is no photo or it fails to load.
    const [failedUrl, setFailedUrl] = useState("")
    const showImage = Boolean(url) && failedUrl !== url
    return (
        <span className={`msgr-avatar msgr-avatar-${size}`}>
            {showImage
                ? <img src={getAvatarSrc(url, API_BASE)} alt="" onError={() => setFailedUrl(url)} />
                : <span aria-hidden="true">{getInitials(name)}</span>}
            {online && <i className="msgr-online" aria-label="Online" />}
        </span>
    )
}

export default function ConversationList({ items, loading, error, activeJobId = null, myId = "" }) {
    const navigate = useNavigate()
    const [query, setQuery] = useState("")
    const [unreadOnly, setUnreadOnly] = useState(false)

    const unreadTotal = items.reduce((sum, item) => sum + Number(item.unread || 0), 0)

    const visible = useMemo(() => {
        const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
        return items.filter((item) => {
            if (unreadOnly && !Number(item.unread)) return false
            const haystack = `${item.title || ""} ${item.other_name || ""} ${item.other_username || ""} ${item.message || ""}`.toLowerCase()
            return words.every((word) => haystack.includes(word))
        })
    }, [items, query, unreadOnly])

    return (
        <aside className="msgr-sidebar" aria-label="Suhbatlar ro‘yxati">
            <div className="msgr-sidebar-head">
                <div className="msgr-sidebar-title">
                    <h2>Suhbatlar</h2>
                    {unreadTotal > 0 && <span className="msgr-count">{unreadTotal}</span>}
                </div>
                <input
                    className="msgr-search"
                    type="search"
                    placeholder="Ism, ish yoki xabar bo‘yicha qidirish"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Suhbatlarni qidirish"
                />
                <div className="msgr-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={!unreadOnly} className={!unreadOnly ? "active" : ""} onClick={() => setUnreadOnly(false)}>Barchasi</button>
                    <button type="button" role="tab" aria-selected={unreadOnly} className={unreadOnly ? "active" : ""} onClick={() => setUnreadOnly(true)}>
                        O‘qilmagan{unreadTotal > 0 ? ` · ${unreadTotal}` : ""}
                    </button>
                </div>
            </div>

            <div className="msgr-list">
                {loading && !items.length && Array.from({ length: 5 }).map((_, index) => (
                    <div className="msgr-item msgr-item-skeleton" key={index}>
                        <span className="msgr-avatar msgr-avatar-md skeleton" />
                        <span className="msgr-item-body">
                            <span className="skeleton skeleton-line" />
                            <span className="skeleton skeleton-line short" />
                        </span>
                    </div>
                ))}
                {error && !items.length && <div className="msgr-list-empty">{error}</div>}
                {!loading && !error && !items.length && (
                    <div className="msgr-list-empty">
                        <strong>Hali suhbatlar yo‘q</strong>
                        <span>Ish qabul qilingach, ish egasi va bajaruvchi shu yerda yozishadi.</span>
                    </div>
                )}
                {!!items.length && !visible.length && (
                    <div className="msgr-list-empty">
                        <span>{unreadOnly ? "O‘qilmagan xabarlar yo‘q." : "Hech narsa topilmadi."}</span>
                    </div>
                )}
                {visible.map((item) => {
                    const unread = Number(item.unread || 0)
                    const name = item.other_name || (item.other_username ? `@${item.other_username}` : "Foydalanuvchi")
                    const active = String(activeJobId) === String(item.job_id)
                    return (
                        <button
                            type="button"
                            key={item.job_id}
                            className={`msgr-item ${active ? "active" : ""} ${unread ? "unread" : ""}`}
                            aria-current={active ? "true" : undefined}
                            onClick={() => navigate(`/chat/${item.job_id}`)}
                        >
                            <Avatar url={item.other_avatar_url} name={name} />
                            <span className="msgr-item-body">
                                <span className="msgr-item-top">
                                    <strong className="msgr-item-name">{name}</strong>
                                    <time className="msgr-item-time">{formatListTime(item.sent_at)}</time>
                                </span>
                                <span className="msgr-item-job">
                                    {item.title || `Ish #${item.job_id}`}
                                    {STATUS_LABELS[item.job_status] && <em> · {STATUS_LABELS[item.job_status]}</em>}
                                </span>
                                <span className="msgr-item-bottom">
                                    <span className={`msgr-item-preview ${item.deleted ? "deleted" : ""}`}>{messagePreview(item, myId)}</span>
                                    {unread > 0 && <span className="msgr-count">{unread > 99 ? "99+" : unread}</span>}
                                </span>
                            </span>
                        </button>
                    )
                })}
            </div>
        </aside>
    )
}
