// One non-overlapping polling loop with visibility pausing and exponential backoff.
// task() resolves to false (or throws) when the request failed.

const defaultEnv = () => ({
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    isHidden: () => typeof document !== "undefined" && document.hidden,
    onVisible: (fn) => {
        if (typeof document === "undefined") return () => {}
        const handler = () => {
            if (!document.hidden) fn()
        }
        document.addEventListener("visibilitychange", handler)
        if (typeof window !== "undefined") window.addEventListener("online", handler)
        return () => {
            document.removeEventListener("visibilitychange", handler)
            if (typeof window !== "undefined") window.removeEventListener("online", handler)
        }
    }
})

export function createPoller(task, {
    interval = 5000,
    pauseWhenHidden = true,
    maxBackoff = 60000,
    runImmediately = true,
    env = defaultEnv()
} = {}) {
    const baseInterval = Number.isFinite(Number(interval)) && Number(interval) > 0 ? Number(interval) : 5000
    const backoffLimit = Number.isFinite(Number(maxBackoff)) && Number(maxBackoff) > 0
        ? Number(maxBackoff)
        : 60000
    let timer = null
    let running = false
    let stopped = false
    let failures = 0
    let rerun = false
    let waiters = []

    const nextDelay = () => failures
        ? Math.min(backoffLimit, baseInterval * 2 ** Math.min(failures, 6))
        : baseInterval

    const settle = () => {
        const done = waiters
        waiters = []
        done.forEach((resolve) => resolve())
    }

    const schedule = () => {
        if (stopped) return
        env.clearTimeout(timer)
        timer = env.setTimeout(() => {
            timer = null
            tick()
        }, nextDelay())
    }

    async function tick() {
        if (stopped) return
        if (running) {
            rerun = true
            return
        }
        if (pauseWhenHidden && env.isHidden()) {
            env.clearTimeout(timer)
            timer = null
            // Keep refresh waiters pending until a real request completes or stop() is called.
            return
        }

        running = true
        env.clearTimeout(timer)
        timer = null
        let ok = true
        try {
            ok = (await task()) !== false
        } catch {
            ok = false
        }
        running = false

        if (stopped) {
            settle()
            return
        }

        failures = ok ? 0 : failures + 1
        if (rerun && ok) {
            rerun = false
            tick()
            return
        }
        // A failed request must respect backoff even if refresh() arrived while it was running.
        rerun = false
        if (!pauseWhenHidden || !env.isHidden()) settle()
        schedule()
    }

    const removeVisibility = pauseWhenHidden ? env.onVisible(() => tick()) : () => {}

    if (runImmediately) tick()
    else schedule()

    return {
        refresh() {
            if (stopped) return Promise.resolve()
            const done = new Promise((resolve) => waiters.push(resolve))
            tick()
            return done
        },
        stop() {
            if (stopped) return
            stopped = true
            env.clearTimeout(timer)
            timer = null
            removeVisibility()
            settle()
        },
        get failures() {
            return failures
        },
        get running() {
            return running
        }
    }
}
