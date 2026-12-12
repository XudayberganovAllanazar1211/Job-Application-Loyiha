import { useSyncExternalStore } from "react"
import { getLanguage, subscribeLanguage } from "./index.js"

// Current interface language; re-renders the caller when it changes.
export function useLanguage() {
    return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage)
}
