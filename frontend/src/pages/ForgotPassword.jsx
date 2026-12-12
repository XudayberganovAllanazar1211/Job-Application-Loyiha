import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { api } from "../api"
import BrandLogo from "../components/BrandLogo"
import LanguageSwitcher from "../components/LanguageSwitcher"
import { t } from "../i18n/index.js"

export default function ForgotPassword() {
    const [step, setStep] = useState(1)
    const [email, setEmail] = useState("")
    const [code, setCode] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    // ok: true shows the notice as a success, otherwise as a warning.
    const [notice, setNotice] = useState({ text: "", ok: false })
    const [loading, setLoading] = useState(false)
    const navigate = useNavigate()

    const showNotice = (text, ok = false) => setNotice({ text, ok })

    const requestCode = async (e) => {
        e.preventDefault()
        showNotice("")

        if (!email.trim()) {
            showNotice(t("auth.reset.error.emailRequired"))
            return
        }

        setLoading(true)
        const result = await api("/forgot-password/send-code", {
            method: "POST",
            body: { email: email.trim().toLowerCase() }
        })
        setLoading(false)

        if (result?.msg) {
            showNotice(result.msg, Boolean(result.ok))
            if (result.ok) {
                setStep(2)
            }
        } else {
            showNotice(t("auth.reset.error.requestFailed"))
        }
    }

    const resetPassword = async (e) => {
        e.preventDefault()
        showNotice("")

        if (!/^\d{6}$/.test(code)) {
            showNotice(t("auth.error.codeIncomplete"))
            return
        }

        if (password.length < 8) {
            showNotice(t("auth.reset.error.tooShort"))
            return
        }

        if (password !== confirmPassword) {
            showNotice(t("auth.error.passwordMismatch"))
            return
        }

        setLoading(true)
        const result = await api("/forgot-password/reset", {
            method: "POST",
            body: {
                email: email.trim().toLowerCase(),
                code,
                password
            }
        })
        setLoading(false)

        if (result?.msg === "ok") {
            showNotice(t("auth.reset.success"), true)
            setTimeout(() => navigate("/login"), 1200)
            return
        }

        showNotice(result?.msg || t("auth.reset.error.failed"))
    }

    return (
        <div className="auth-page">
            <section className="auth-hero">
                <div className="auth-hero-card">
                    <div className="brand">
                        <div className="brand-badge"><BrandLogo size={46} /></div>
                        <div>
                            <div className="brand-name">FinJob</div>
                            <div className="helper">{t("auth.tagline")}</div>
                        </div>
                    </div>
                    <h1 className="hero-title">{t("auth.reset.heroTitle")}</h1>
                    <p className="hero-text">
                        {t("auth.reset.heroText")}
                    </p>
                    <div className="hero-points">
                        <div className="hero-point">{t("auth.reset.point1")}</div>
                        <div className="hero-point">{t("auth.reset.point2")}</div>
                        <div className="hero-point">{t("auth.reset.point3")}</div>
                    </div>
                </div>
            </section>

            <section className="auth-hero">
                <div className="auth-card">
                    <LanguageSwitcher compact className="auth-lang" />
                    <h2 style={{ marginTop: 0 }}>{t("auth.reset.title")}</h2>
                    <p className="muted" style={{ marginTop: 0 }}>
                        {step === 1 ? t("auth.reset.subtitleEmail") : t("auth.reset.subtitleCode")}
                    </p>

                    {notice.text && (
                        <div className={notice.ok ? "notice ok" : "notice warn"} style={{ marginBottom: 14 }}>
                            {notice.text}
                        </div>
                    )}

                    {step === 1 ? (
                        <form className="form" onSubmit={requestCode}>
                            <input
                                className="input"
                                type="email"
                                placeholder={t("auth.emailPlaceholder")}
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                            <button className="btn btn-primary" disabled={loading}>
                                {loading ? t("auth.sending") : t("auth.reset.sendCode")}
                            </button>
                        </form>
                    ) : (
                        <form className="form" onSubmit={resetPassword}>
                            <input
                                className="input"
                                type="text"
                                inputMode="numeric"
                                maxLength="6"
                                placeholder={t("auth.reset.codePlaceholder")}
                                value={code}
                                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                                required
                            />
                            <input
                                className="input"
                                type="password"
                                placeholder={t("auth.reset.newPassword")}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                            <input
                                className="input"
                                type="password"
                                placeholder={t("auth.reset.confirmPassword")}
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                            />
                            <button className="btn btn-primary" disabled={loading}>
                                {loading ? t("auth.reset.saving") : t("auth.reset.save")}
                            </button>
                            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                                {t("auth.reset.otherEmail")}
                            </button>
                        </form>
                    )}

                    <p style={{ marginTop: 16 }}>
                        <Link className="link" to="/login">{t("auth.reset.backToLogin")}</Link>
                    </p>
                </div>
            </section>
        </div>
    )
}
