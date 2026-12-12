import { useEffect, useRef, useState } from "react"
import { getLanguage, t } from "../i18n/index.js"

const GOOGLE_SCRIPT_ID = "google-identity-services"

export default function GoogleAuthButton({ onSuccess, disabled = false }) {
    const buttonRef = useRef(null)
    const [error, setError] = useState("")
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

    useEffect(() => {
        if (!clientId || disabled) return

        const render = () => {
            if (!window.google?.accounts?.id || !buttonRef.current) return
            buttonRef.current.innerHTML = ""
            // Google needs a fixed pixel width (200–400); fit it to the space we have so it
            // does not stretch the page on phones.
            const available = Math.floor(buttonRef.current.clientWidth || 360)
            const width = Math.max(200, Math.min(360, available))
            window.google.accounts.id.initialize({
                client_id: clientId,
                callback: (response) => {
                    if (response?.credential) onSuccess(response.credential)
                },
                ux_mode: "popup"
            })
            window.google.accounts.id.renderButton(buttonRef.current, {
                type: "standard",
                theme: "outline",
                size: "large",
                shape: "rectangular",
                text: "continue_with",
                // Google writes the button text itself; ask for the interface language.
                locale: getLanguage(),
                width
            })
        }

        const existing = document.getElementById(GOOGLE_SCRIPT_ID)
        if (existing) {
            if (window.google?.accounts?.id) {
                render()
            } else {
                existing.addEventListener("load", render, { once: true })
            }
            return
        }

        const script = document.createElement("script")
        script.id = GOOGLE_SCRIPT_ID
        script.src = "https://accounts.google.com/gsi/client"
        script.async = true
        script.defer = true
        script.onload = render
        script.onerror = () => setError(t("auth.google.loadFailed"))
        document.head.appendChild(script)
    }, [clientId, disabled, onSuccess])

    if (!clientId) {
        const [before, after] = t("auth.google.notConfigured").split("{name}")
        return (
            <div className="notice warn" style={{ marginTop: 12 }}>
                {before}<strong>VITE_GOOGLE_CLIENT_ID</strong>{after}
            </div>
        )
    }

    return (
        <div style={{ marginTop: 12 }}>
            <div ref={buttonRef} style={{ minHeight: 44, display: "flex", justifyContent: "center" }} />
            {error && <div className="notice warn" style={{ marginTop: 8 }}>{error}</div>}
        </div>
    )
}
