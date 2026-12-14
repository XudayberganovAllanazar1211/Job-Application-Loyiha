import { useState } from "react"
import { api } from "../api"
import { t } from "../i18n/index.js"

// Changing the account e-mail: a 6-digit code goes to the new address and must be
// entered here. Password accounts also confirm their current password.
// It sits inside the profile <form>, so it uses no <form> of its own: Enter runs this
// step instead of saving the whole profile.
export default function EmailChangeForm({ currentEmail, needsPassword, onChanged, onCancel }) {
    const [step, setStep] = useState("email")
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [code, setCode] = useState("")
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState({ text: "", ok: false })

    const sendCode = async (event) => {
        event?.preventDefault()
        if (busy) return
        const nextEmail = email.trim().toLowerCase()
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nextEmail)) {
            setMessage({ text: t("profile.emailChange.invalidEmail"), ok: false })
            return
        }
        if (nextEmail === String(currentEmail || "").toLowerCase()) {
            setMessage({ text: t("profile.emailChange.sameEmail"), ok: false })
            return
        }
        setBusy(true)
        const result = await api("/profile/email/send-code", {
            method: "POST",
            token: localStorage.getItem("token") || "",
            body: { email: nextEmail, password: needsPassword ? password : "" }
        })
        setBusy(false)
        if (result?.ok) {
            setStep("code")
            setCode("")
            setMessage({ text: t("profile.emailChange.codeSent", { email: nextEmail }), ok: true })
        } else {
            setMessage({ text: result?.msg || t("profile.emailChange.failed"), ok: false })
        }
    }

    const verify = async (event) => {
        event?.preventDefault()
        if (busy) return
        if (!/^\d{6}$/.test(code.trim())) {
            setMessage({ text: t("profile.emailChange.codeFormat"), ok: false })
            return
        }
        setBusy(true)
        const result = await api("/profile/email/verify", {
            method: "POST",
            token: localStorage.getItem("token") || "",
            body: { code: code.trim() }
        })
        setBusy(false)
        if (result?.ok) {
            setPassword("")
            onChanged?.(result.email)
        } else {
            setMessage({ text: result?.msg || t("profile.emailChange.failed"), ok: false })
        }
    }

    const onEnter = (action) => (event) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        action()
    }

    return (
        <div className="profile-email-change" role="group" aria-label={t("profile.emailChange.open")}>
            {step === "email" ? (
                <div>
                    <label htmlFor="email-change-new" className="helper profile-label">{t("profile.emailChange.newEmail")}</label>
                    <input id="email-change-new" className="input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} onKeyDown={onEnter(sendCode)} required />
                    {needsPassword && (
                        <>
                            <label htmlFor="email-change-password" className="helper profile-label">{t("profile.emailChange.password")}</label>
                            <input id="email-change-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={onEnter(sendCode)} required />
                        </>
                    )}
                    <p className="profile-email-change-help">{t("profile.emailChange.help")}</p>
                    <div className="profile-email-change-actions">
                        <button type="button" className="btn btn-primary" onClick={sendCode} disabled={busy || !email.trim() || (needsPassword && !password)}>
                            {busy ? t("profile.emailChange.sending") : t("profile.emailChange.sendCode")}
                        </button>
                        <button type="button" className="btn btn-secondary" onClick={onCancel}>{t("profile.cancel")}</button>
                    </div>
                </div>
            ) : (
                <div>
                    <label htmlFor="email-change-code" className="helper profile-label">{t("profile.emailChange.code")}</label>
                    <input
                        id="email-change-code"
                        className="input profile-email-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                        onKeyDown={onEnter(verify)}
                        required
                    />
                    <div className="profile-email-change-actions">
                        <button type="button" className="btn btn-primary" onClick={verify} disabled={busy || code.length !== 6}>
                            {busy ? t("profile.emailChange.confirming") : t("profile.emailChange.confirm")}
                        </button>
                        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setStep("email"); setMessage({ text: "", ok: false }) }}>
                            {t("profile.emailChange.back")}
                        </button>
                    </div>
                </div>
            )}
            {message.text && (
                <p className={message.ok ? "profile-email-change-msg ok" : "profile-email-change-msg"} role={message.ok ? "status" : "alert"}>{message.text}</p>
            )}
        </div>
    )
}
