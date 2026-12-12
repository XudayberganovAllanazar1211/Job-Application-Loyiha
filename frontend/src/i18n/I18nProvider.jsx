import { Fragment } from "react"
import { useLanguage } from "./useLanguage.js"

// Remounts the app when the language changes, so every t() call (also inside memoised
// values and plain helper modules) is evaluated again. The URL is kept, so the user stays
// on the same page; unsaved form input is reset, which is acceptable for a rare switch.
export default function I18nProvider({ children }) {
    const language = useLanguage()
    return <Fragment key={language}>{children}</Fragment>
}
