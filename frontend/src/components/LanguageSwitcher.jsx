import { LANGUAGES, getLanguage, setLanguage, t } from "../i18n/index.js"
import Icon from "./Icon"

// Language picker. Language names stay in their own language so everyone can find theirs.
export default function LanguageSwitcher({ className = "", compact = false }) {
    const current = getLanguage()
    return (
        <label className={`lang-switch ${compact ? "compact" : ""} ${className}`.trim()}>
            <span className="lang-switch-icon" aria-hidden="true"><Icon name="globe" size={16} /></span>
            <select value={current} onChange={(event) => setLanguage(event.target.value)} aria-label={t("common.language")}>
                {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code}>{compact ? item.short : item.label}</option>
                ))}
            </select>
        </label>
    )
}
