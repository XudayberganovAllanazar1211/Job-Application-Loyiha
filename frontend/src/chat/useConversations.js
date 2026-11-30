import { useCallback, useEffect, useState } from "react"
import { api } from "../api"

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
            setError(result?.msg || "Suhbatlarni yuklab bo‘lmadi.")
        }
        setLoading(false)
    }, [token])

    useEffect(() => {
        const first = async () => {
            await refresh()
        }
        first()
        const interval = setInterval(refresh, 5000)
        document.addEventListener("visibilitychange", refresh)
        return () => {
            clearInterval(interval)
            document.removeEventListener("visibilitychange", refresh)
        }
    }, [refresh])

    return { items, loading, error, refresh }
}
