import { useCallback, useEffect, useState } from "react"
import AppLayout from "../components/AppLayout"
import { useNavigate } from "react-router-dom"
import { api } from "../api"
import { t } from "../i18n/index.js"

export default function Leaderboard() {
    const [activeTab, setActiveTab] = useState("creators") // 'creators' yoki 'workers'
    const [data, setData] = useState({ creators: [], workers: [] })
    const [loading, setLoading] = useState(true)
    const navigate = useNavigate()
    const token = localStorage.getItem("token") || ""

    const load = useCallback(async () => {
        const result = await api("/leaderboard", { token })
        if (result.creators || result.workers) {
            setData({
                creators: result.creators || [],
                workers: result.workers || []
            })
        }
        setLoading(false)
    }, [token])

    useEffect(() => {
        const loadOnMount = async () => {
            await load()
        }
        loadOnMount()
    }, [load])

    const currentList = activeTab === "creators" ? data.creators : data.workers

    const getRankIcon = (index) => {
        return `#${index + 1}`
    }

    return (
        <AppLayout
            title={t("profile.leaderboard.title")}
            subtitle={t("profile.leaderboard.subtitle")}
        >
            {/* TABS (Tugmalar) QISMI */}
            <div className="card" style={{ marginBottom: 18 }}>
                <div className="actions" style={{ display: "flex", gap: "10px", width: "100%" }}>
                    <button
                        className={`btn ${activeTab === "creators" ? "btn-primary" : "btn-secondary"}`}
                        style={{ flex: 1 }}
                        onClick={() => setActiveTab("creators")}
                    >
                        {t("profile.leaderboard.clientsTab")}
                    </button>
                    <button
                        className={`btn ${activeTab === "workers" ? "btn-primary" : "btn-secondary"}`}
                        style={{ flex: 1 }}
                        onClick={() => setActiveTab("workers")}
                    >
                        {t("profile.leaderboard.workersTab")}
                    </button>
                </div>
            </div>

            {/* RO'YXAT QISMI */}
            <div className="card">
                <h3 style={{ marginBottom: 18 }}>
                    {activeTab === "creators" ? t("profile.leaderboard.clientsTitle") : t("profile.leaderboard.workersTitle")}
                </h3>

                <div className="leaderboard-list">
                    {loading ? (
                        <div className="empty-state">{t("profile.leaderboard.loading")}</div>
                    ) : currentList.length > 0 ? (
                        currentList.map((user, idx) => (
                            <div key={user.id} className={idx < 3 ? "leaderboard-item top" : "leaderboard-item"}>
                                <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
                                    <div className="leaderboard-rank">{getRankIcon(idx)}</div>
                                    <div>
                                        <button
                                            type="button"
                                            className="leaderboard-profile-link"
                                            onClick={() => navigate(`/profiles/${user.username}`)}
                                        >
                                            {user.name}
                                        </button>
                                        <div className="helper">@{user.username}</div>
                                    </div>
                                </div>
                                <div className="leaderboard-count">{t("profile.leaderboard.jobs", { count: user.count })}</div>
                            </div>
                        ))
                    ) : (
                        <div className="empty-state">{t("profile.leaderboard.empty")}</div>
                    )}
                </div>
            </div>
        </AppLayout>
    )
}