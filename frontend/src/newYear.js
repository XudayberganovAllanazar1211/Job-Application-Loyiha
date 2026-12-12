// New Year mode: falling snow and Santa hats on avatars. Each person turns it on for
// themselves; the choice is kept in this browser. Off by default.
import { useSyncExternalStore } from "react"

const STORAGE_KEY = "finjob-newyear"
const listeners = new Set()

function readStored() {
    try {
        return globalThis.localStorage?.getItem(STORAGE_KEY) === "on"
    } catch {
        return false
    }
}

let enabled = readStored()

function applyToDocument() {
    if (typeof document === "undefined") return
    if (enabled) document.documentElement.dataset.newyear = "on"
    else delete document.documentElement.dataset.newyear
}
applyToDocument()

export function isNewYearOn() {
    return enabled
}

export function setNewYear(value) {
    const next = Boolean(value)
    if (next === enabled) return
    enabled = next
    try {
        globalThis.localStorage?.setItem(STORAGE_KEY, next ? "on" : "off")
    } catch {
        // Storage blocked: the mode still works until the page is reloaded.
    }
    applyToDocument()
    listeners.forEach((listener) => listener(next))
}

export function toggleNewYear() {
    setNewYear(!enabled)
}

function subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

export function useNewYear() {
    return useSyncExternalStore(subscribe, isNewYearOn, isNewYearOn)
}
