import { test } from "node:test"
import assert from "node:assert/strict"
import { createPoller } from "./polling.js"

function fakeEnv() {
    let now = 0
    let nextId = 1
    const timers = new Map()
    const visibility = new Set()
    let hidden = false
    return {
        setTimeout(fn, delay) {
            const id = nextId++
            timers.set(id, { fn, at: now + delay })
            return id
        },
        clearTimeout(id) {
            timers.delete(id)
        },
        isHidden: () => hidden,
        onVisible(fn) {
            visibility.add(fn)
            return () => visibility.delete(fn)
        },
        setHidden(value) {
            hidden = value
            if (!hidden) [...visibility].forEach((fn) => fn())
        },
        async advance(ms) {
            now += ms
            let due = [...timers.entries()].filter(([, timer]) => timer.at <= now)
            while (due.length) {
                for (const [id, timer] of due) {
                    timers.delete(id)
                    timer.fn()
                }
                await flush()
                due = [...timers.entries()].filter(([, timer]) => timer.at <= now)
            }
        },
        get timerCount() { return timers.size },
        get listenerCount() { return visibility.size }
    }
}

const flush = async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
}
const deferred = () => {
    let resolve
    const promise = new Promise((done) => { resolve = done })
    return { promise, resolve }
}

test("runs immediately and then at the configured interval", async () => {
    const env = fakeEnv()
    let calls = 0
    const poller = createPoller(() => { calls += 1 }, { interval: 1000, env })
    await flush()
    assert.equal(calls, 1)
    await env.advance(999)
    assert.equal(calls, 1)
    await env.advance(1)
    assert.equal(calls, 2)
    poller.stop()
})

test("never overlaps; refreshes during a request coalesce into one follow-up", async () => {
    const env = fakeEnv()
    const first = deferred()
    const second = deferred()
    let calls = 0
    const poller = createPoller(() => (++calls === 1 ? first.promise : second.promise), { interval: 1000, env })
    const a = poller.refresh()
    const b = poller.refresh()
    assert.equal(calls, 1)
    first.resolve(true)
    await flush()
    assert.equal(calls, 2)
    second.resolve(true)
    await Promise.all([a, b])
    assert.equal(calls, 2)
    poller.stop()
})

test("pauses while hidden and keeps refresh pending until visible data arrives", async () => {
    const env = fakeEnv()
    env.setHidden(true)
    let calls = 0
    const poller = createPoller(() => { calls += 1 }, { interval: 1000, env })
    const refreshed = poller.refresh()
    await flush()
    assert.equal(calls, 0)
    env.setHidden(false)
    await refreshed
    assert.equal(calls, 1)
    poller.stop()
})

test("backs off after failures and recovers after a successful request", async () => {
    const env = fakeEnv()
    let calls = 0
    const poller = createPoller(() => (++calls === 1 ? false : true), { interval: 1000, maxBackoff: 5000, env })
    await flush()
    assert.equal(poller.failures, 1)
    await env.advance(1999)
    assert.equal(calls, 1)
    await env.advance(1)
    assert.equal(calls, 2)
    assert.equal(poller.failures, 0)
    poller.stop()
})

test("a refresh during a failed request does not bypass exponential backoff", async () => {
    const env = fakeEnv()
    const first = deferred()
    let calls = 0
    const poller = createPoller(() => (++calls === 1 ? first.promise : true), { interval: 1000, env })
    const refreshed = poller.refresh()
    assert.equal(calls, 1)
    first.resolve(false)
    await flush()
    assert.equal(poller.failures, 1)
    assert.equal(calls, 1)
    let resolved = false
    refreshed.then(() => { resolved = true })
    await flush()
    assert.equal(resolved, false)
    await env.advance(1999)
    assert.equal(calls, 1)
    await env.advance(1)
    await refreshed
    assert.equal(calls, 2)
    poller.stop()
})

test("stop clears timers and listeners and resolves pending refreshes", async () => {
    const env = fakeEnv()
    const request = deferred()
    const poller = createPoller(() => request.promise, { interval: 1000, env })
    const refreshed = poller.refresh()
    assert.equal(env.listenerCount, 1)
    poller.stop()
    await refreshed
    assert.equal(env.listenerCount, 0)
    assert.equal(env.timerCount, 0)
    request.resolve(true)
    await flush()
    assert.equal(poller.running, false)
})
