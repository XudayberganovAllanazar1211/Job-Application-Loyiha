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

    const getRankIcon = (index) => index + 1

    return (
        <AppLayout
            title={t("profile.leaderboard.title")}
            subtitle={t("profile.leaderboard.subtitle")}
        >
            <div className="card">
                <div className="leaderboard-head">
                    <h3 className="section-title">
                        {activeTab === "creators" ? t("profile.leaderboard.clientsTitle") : t("profile.leaderboard.workersTitle")}
                    </h3>
                    <div className="db-tabs leaderboard-tabs" role="tablist" aria-label={t("profile.leaderboard.title")}>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "creators"}
                            className={activeTab === "creators" ? "active" : ""}
                            onClick={() => setActiveTab("creators")}
                        >
                            {t("profile.leaderboard.clientsTab")}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === "workers"}
                            className={activeTab === "workers" ? "active" : ""}
                            onClick={() => setActiveTab("workers")}
                        >
                            {t("profile.leaderboard.workersTab")}
                        </button>
                    </div>
                </div>

                <div className="leaderboard-list">
                    {loading ? (
                        <div className="empty-state">{t("profile.leaderboard.loading")}</div>
                    ) : currentList.length > 0 ? (
                        currentList.map((user, idx) => (
                            <div key={user.id} className={idx < 3 ? "leaderboard-item top" : "leaderboard-item"}>
                                <div className="leaderboard-person">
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