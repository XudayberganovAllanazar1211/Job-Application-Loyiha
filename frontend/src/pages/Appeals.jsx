import { useCallback, useEffect, useState } from "react"
import { Navigate } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { getLocale, hasTranslation, t } from "../i18n/index.js"

// Text for a machine value (block type, appeal status): the translation when one
// exists, otherwise the raw value.
function labelFor(prefix, value) {
    const key = prefix + value
    return hasTranslation(key) ? t(key) : value
}

function formatDate(value) {
    if (!value) return "—"
    const d = new Date(String(value).replace(" ", "T"))
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString(getLocale())
}

export default function Appeals() {
    const token = localStorage.getItem("token") || ""
    const [data, setData] = useState(null)
    const [selectedBlock, setSelectedBlock] = useState(null)
    const [text, setText] = useState("")
    const [notice, setNotice] = useState("")
    const [loading, setLoading] = useState(false)

    const load = useCallback(async () => {
        const result = await api("/appeals", { token })
        if (result?.ok) setData(result)
        else setNotice(result?.msg || t("admin.myAppeals.loadFailed"))
    }, [token])

    useEffect(() => {
        if (!token) return
        const loadOnMount = async () => {
            await load()
        }
        loadOnMount()
    }, [token, load])

    const submit = async (event) => {
        event.preventDefault()
        if (!selectedBlock) return
        setLoading(true)
        setNotice("")
        const result = await api("/appeals", {
            method: "POST",
            token,
            body: { block_id: selectedBlock.id, appeal_text: text }
        })
        if (result?.ok) {
            setText("")
            setSelectedBlock(null)
            setNotice(t("admin.myAppeals.sent"))
            await load()
        } else {
            setNotice(result?.msg || t("admin.myAppeals.sendFailed"))
        }
        setLoading(false)
    }

    if (!token) return <Navigate to="/login" replace />

    return (
        <AppLayout title={t("admin.myAppeals.title")} subtitle={t("admin.myAppeals.subtitle")}>
            {notice && <div className="notice ok" style={{ marginBottom: 16 }}>{notice}</div>}

            <div className="appeals-layout">
                <div className="card appeals-hero">
                    <span className="appeals-eyebrow">{t("admin.myAppeals.hero.eyebrow")}</span>
                    <h2>{t("admin.myAppeals.hero.title")}</h2>
                    <p>{t("admin.myAppeals.hero.text")}</p>
                </div>

                <div className="card appeals-section">
                    <div className="appeals-section-head">
                        <div><span>{t("admin.myAppeals.active.eyebrow")}</span><h2>{t("admin.myAppeals.active.title")}</h2></div>
                        <button className="btn btn-secondary" onClick={load}>{t("admin.refresh")}</button>
                    </div>
                    {data?.active_blocks?.length ? (
                        <div className="appeal-block-grid">
                            {data.active_blocks.map((block) => (
                                <div className="appeal-block-card" key={block.id}>
                                    <div className="appeal-block-top">
                                        <span className="admin-badge danger">{labelFor("admin.blockType.", block.block_type)}</span>
                                        <strong>#{block.id}</strong>
                                    </div>
                                    <p><b>{t("admin.myAppeals.reason")}</b> {block.reason}</p>
                                    <p><b>{t("admin.myAppeals.since")}</b> {formatDate(block.created_at)}</p>
                                    <p><b>{t("admin.myAppeals.ends")}</b> {block.expires_at ? formatDate(block.expires_at) : t("admin.noEndDate")}</p>
                                    <button className="btn btn-primary" onClick={() => setSelectedBlock(block)}>{t("admin.myAppeals.appeal")}</button>
                                </div>
                            ))}
                        </div>
                    ) : <div className="empty-state">{t("admin.myAppeals.noBlocks")}</div>}
                </div>

                <div className="card appeals-section">
                    <div className="appeals-section-head">
                        <div><span>{t("admin.myAppeals.history.eyebrow")}</span><h2>{t("admin.myAppeals.history.title")}</h2></div>
                    </div>
                    {data?.appeals?.length ? (
                        <div className="appeal-history">
                            {data.appeals.map((item) => (
                                <div className="appeal-history-item" key={item.id}>
                                    <div>
                                        <div className="appeal-history-title">
                                            <strong>{t("admin.myAppeals.appealNumber", { id: item.id })}</strong>
                                            <span className={"admin-badge " + (item.status === "approved" ? "success" : item.status === "rejected" ? "danger" : "neutral")}>{labelFor("admin.appealStatus.", item.status)}</span>
                                        </div>
                                        <p><b>{t("admin.myAppeals.block")}</b> #{item.block_id} · {labelFor("admin.blockType.", item.block_type)}</p>
                                        <p><b>{t("admin.myAppeals.blockReason")}</b> {item.block_reason}</p>
                                        <p><b>{t("admin.myAppeals.yourText")}</b> {item.appeal_text}</p>
                                        {item.admin_response && <p><b>{t("admin.myAppeals.adminReply")}</b> {item.admin_response}</p>}
                                    </div>
                                    <div className="appeal-history-meta">{formatDate(item.created_at)}{item.reviewed_at ? " · " + t("admin.myAppeals.reviewedAt", { date: formatDate(item.reviewed_at) }) : ""}</div>
                                </div>
                            ))}
                        </div>
                    ) : <div className="empty-state">{t("admin.myAppeals.noAppeals")}</div>}
                </div>
            </div>

            {selectedBlock && (
                <div className="admin-modal-backdrop" onClick={() => setSelectedBlock(null)}>
                    <div className="card admin-modal appeal-modal" onClick={(event) => event.stopPropagation()}>
                        <div className="admin-modal-head">
                            <div>
                                <span className="admin-search-eyebrow">{t("admin.myAppeals.modal.eyebrow", { id: selectedBlock.id })}</span>
                                <h3>{labelFor("admin.blockType.", selectedBlock.block_type)}</h3>
                                <p>{t("admin.myAppeals.modal.reason", { reason: selectedBlock.reason })}</p>
                            </div>
                            <button className="admin-modal-close" onClick={() => setSelectedBlock(null)} aria-label={t("admin.close")}>×</button>
                        </div>
                        <form className="admin-user-form" onSubmit={submit}>
                            <label>
                                {t("admin.myAppeals.modal.label")}
                                <textarea className="input admin-textarea appeal-textarea" minLength="10" maxLength="4000" value={text} onChange={(event) => setText(event.target.value)} placeholder={t("admin.myAppeals.modal.placeholder")} />
                            </label>
                            <div className="appeal-character-count">{text.length}/4000</div>
                            <div className="admin-modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setSelectedBlock(null)}>{t("admin.cancel")}</button>
                                <button type="submit" className="btn btn-primary" disabled={loading || text.trim().length < 10}>{loading ? t("admin.myAppeals.modal.sending") : t("admin.myAppeals.modal.send")}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppLayout>
    )
}
