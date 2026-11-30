import { useState } from "react"
import { useLocation } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import ConversationList from "../chat/ConversationList"
import { useConversations } from "../chat/useConversations"

export default function Conversations() {
    const location = useLocation()
    const token = localStorage.getItem("token") || ""
    const me = JSON.parse(localStorage.getItem("user") || "null")
    const { items, loading, error } = useConversations(token)
    const [notice, setNotice] = useState(location.state?.notice || "")

    return (
        <AppLayout title="Suhbatlar" subtitle="Barcha ishlar bo‘yicha yozishmalar." fullBleed>
            {notice && (
                <div className="notice warn msgr-notice">
                    {notice}
                    <button type="button" className="msgr-notice-close" onClick={() => setNotice("")} aria-label="Yopish">×</button>
                </div>
            )}
            <div className="messenger messenger-list-only">
                <ConversationList items={items} loading={loading} error={error} myId={String(me?.id ?? "")} />
                <section className="msgr-thread msgr-placeholder" aria-hidden="true">
                    <div className="msgr-placeholder-inner">
                        <span className="msgr-placeholder-icon">💬</span>
                        <h3>Suhbatni tanlang</h3>
                        <p>Chap tomondagi ro‘yxatdan suhbatni oching. Xabarlar har bir ish bo‘yicha alohida saqlanadi.</p>
                    </div>
                </section>
            </div>
        </AppLayout>
    )
}
