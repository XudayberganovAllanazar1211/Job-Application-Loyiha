import { useState } from "react"
import { useLocation } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import ConversationList from "../chat/ConversationList"
import { useConversations } from "../chat/useConversations"
import { t } from "../i18n/index.js"

export default function Conversations() {
    const location = useLocation()
    const token = localStorage.getItem("token") || ""
    const me = JSON.parse(localStorage.getItem("user") || "null")
    const { items, loading, error } = useConversations(token)
    // The chat page passes a translation key, so the notice follows the current language.
    const [notice, setNotice] = useState(location.state?.noticeKey ? t(location.state.noticeKey) : location.state?.notice || "")

    return (
        <AppLayout title={t("chat.list.title")} subtitle={t("chat.list.subtitle")} fullBleed>
            {notice && (
                <div className="notice warn msgr-notice">
                    {notice}
                    <button type="button" className="msgr-notice-close" onClick={() => setNotice("")} aria-label={t("chat.common.close")}><Icon name="x" size={16} /></button>
                </div>
            )}
            <div className="messenger messenger-list-only">
                <ConversationList items={items} loading={loading} error={error} myId={String(me?.id ?? "")} />
                <section className="msgr-thread msgr-placeholder" aria-hidden="true">
                    <div className="msgr-placeholder-inner">
                        <span className="msgr-placeholder-icon"><Icon name="chat" size={24} /></span>
                        <h3>{t("chat.placeholder.title")}</h3>
                        <p>{t("chat.placeholder.text")}</p>
                    </div>
                </section>
            </div>
        </AppLayout>
    )
}
