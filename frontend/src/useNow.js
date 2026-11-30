import { useEffect, useState } from "react"

// Current time (ms) that re-renders the component every `intervalMs`.
// Use it instead of calling Date.now() during render, which makes renders impure.
export function useNow(intervalMs = 60000) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        return () => clearInterval(timer)
    }, [intervalMs])
    return now
}
