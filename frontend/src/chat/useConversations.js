import { useCallback, useState } from "react"
import { api } from "../api"
import { usePoller } from "./usePoller"
import { t } from "../i18n/index.js"

// Polls the conversation list while mounted (paused while the tab is hidden).
export function useConversations(token) {
    const [items, setItems] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState("")

    const refresh = useCallback(async () => {
        if (typeof document !== "undefined" && document.hidden) return
        const result = await api("/conversations", { token })
        if (Array.isArray(result)) {
            setItems(result)
            setError("")
        } else {
            setError(result?.msg || t("chat.list.loadFailed"))
        }
        setLoading(false)
    }, [token])

    const pollRefresh = usePoller(refresh, 5000, { enabled: Boolean(token), pauseWhenHidden: true })

    return { items, loading, error, refresh: pollRefresh }
}
