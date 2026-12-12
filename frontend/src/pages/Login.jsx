import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { api } from "../api"
import GoogleAuthButton from "../components/GoogleAuthButton"
import BrandLogo from "../components/BrandLogo"
import LanguageSwitcher from "../components/LanguageSwitcher"
import { t } from "../i18n/index.js"

export default function Login() {
    const [form, setForm] = useState({ username: "", password: "" })
    const location = useLocation()
    // The sign-in gate passes a key, so the message follows a language switch.
    const [notice, setNotice] = useState(location.state?.messageKey ? t(location.state.messageKey) : location.state?.message || "")
    const [loading, setLoading] = useState(false)
    const navigate = useNavigate()

    const continueAfterLogin = () => {
        const destination = location.state?.from
        if (destination?.pathname) {
            navigate(
                `${destination.pathname}${destination.search || ""}${destination.hash || ""}`,
                { replace: true }
            )
        } else {
            navigate("/", { replace: true })
        }
    }

    const handleGoogleSuccess = async (credential) => {
        setNotice("")
        setLoading(true)

        const result = await api("/auth/google", {
            method: "POST",
            body: { credential }
        })

        if (result?.token) {
            localStorage.setItem("token", result.token)
            const profile = await api("/profile", { token: result.token })
            if (profile?.id) {
                localStorage.setItem("user", JSON.stringify(profile))
            }
            continueAfterLogin()
            return
        }

        setLoading(false)
        setNotice(result?.msg || t("auth.login.googleFailed"))
    }

    const submit = async (e) => {
        e.preventDefault()
        setNotice("")
        setLoading(true)

        const result = await api("/login", {
            method: "POST",
            body: form
        })

        setLoading(false)

        if (result?.token) {
            localStorage.setItem("token", result.token)
            const profile = await api("/profile", { token: result.token })
            if (profile?.id) {
                localStorage.setItem("user", JSON.stringify(profile))
            }
            continueAfterLogin()
            return
        }

        setNotice(result?.msg || t("auth.login.failed"))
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
                    <h1 className="hero-title">{t("auth.login.heroTitle")}</h1>
                    <p className="hero-text">
                        {t("auth.login.heroText")}
                    </p>
                    <div className="hero-points">
                        <div className="hero-point">{t("auth.login.point1")}</div>
                        <div className="hero-point">{t("auth.login.point2")}</div>
                        <div className="hero-point">{t("auth.login.point3")}</div>
                    </div>
                    <Link to="/" className="landing-back-link">{t("auth.backHome")}</Link>
                </div>
            </section>

            <section className="auth-hero">
                <div className="auth-card">
                    <LanguageSwitcher compact className="auth-lang" />
                    <h2 style={{ marginTop: 0 }}>{t("auth.login.title")}</h2>
                    <p className="muted" style={{ marginTop: 0 }}>
                        {t("auth.login.subtitle")}
                    </p>

                    {notice && <div className="notice warn auth-gate-notice" role="status">{notice}</div>}

                    <form className="form" onSubmit={submit}>
                        <input
                            className="input"
                            placeholder={t("auth.login.usernamePlaceholder")}
                            value={form.username}
                            onChange={(e) => setForm({ ...form, username: e.target.value })}
                            required
                        />
                        <input
                            className="input"
                            type="password"
                            placeholder={t("auth.passwordPlaceholder")}
                            value={form.password}
                            onChange={(e) => setForm({ ...form, password: e.target.value })}
                            required
                        />
                        <button className="btn btn-primary" disabled={loading}>
                            {loading ? t("auth.login.submitting") : t("auth.login.submit")}
                        </button>
                    </form>

                    <div style={{ textAlign: "center", marginTop: 16 }}>
                        <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>{t("auth.login.orGoogle")}</div>
                        <GoogleAuthButton onSuccess={handleGoogleSuccess} disabled={loading} />
                    </div>

                    <p style={{ marginTop: 16 }}>
                        <Link className="link" to="/forgot-password">{t("auth.login.forgotLink")}</Link>
                    </p>

                    <p style={{ marginTop: 8 }}>
                        {t("auth.login.noAccount")} <Link className="link" to="/register" state={location.state}>{t("auth.login.signUpLink")}</Link>
                    </p>
                    <div className="auth-legal-links">
                        <Link to="/privacy">{t("auth.legal.privacy")}</Link>
                        <Link to="/terms">{t("auth.legal.terms")}</Link>
                        <Link to="/community-rules">{t("auth.legal.rules")}</Link>
                    </div>
                </div>
            </section>
        </div>
    )
}
