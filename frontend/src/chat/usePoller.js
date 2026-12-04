import { useCallback, useEffect, useRef } from "react"
import { createPoller } from "./polling.js"

// One polling loop per mounted component. The task ref keeps the latest callback
// without restarting the loop when a component recreates its task function.
export function usePoller(task, interval, { enabled = true, pauseWhenHidden = true } = {}) {
    const taskRef = useRef(task)
    const pollerRef = useRef(null)

    useEffect(() => {
        taskRef.current = task
    }, [task])

    useEffect(() => {
        if (!enabled) return undefined
        const poller = createPoller(() => taskRef.current(), { interval, pauseWhenHidden })
        pollerRef.current = poller
        return () => {
            poller.stop()
            if (pollerRef.current === poller) pollerRef.current = null
        }
    }, [enabled, interval, pauseWhenHidden])

    return useCallback(() => pollerRef.current?.refresh() ?? Promise.resolve(), [])
}
