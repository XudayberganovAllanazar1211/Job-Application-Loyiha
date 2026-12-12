import { Fragment, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { api } from "../api"
import GoogleAuthButton from "../components/GoogleAuthButton"
import BrandLogo from "../components/BrandLogo"
import LanguageSwitcher from "../components/LanguageSwitcher"
import { t } from "../i18n/index.js"

// Puts links into a translated sentence: "{terms}" in the text becomes links.terms.
// Word order differs between languages, so the sentence stays one translation.
function withLinks(text, links) {
    return text.split(/(\{\w+\})/).map((part, index) => {
        const link = links[part.slice(1, -1)]
        return part.startsWith("{") && link ? <Fragment key={index}>{link}</Fragment> : part
    })
}

export default function Register() {
    const [form, setForm] = useState({
        username: "",
        email: "",
        password: "",
        confirm_password: "",
        first_name: "",
        last_name: "",
        birthday: ""
    })

    const [step, setStep] = useState(1) // 1: Ma'lumotlarni kiritish, 2: Kodni tasdiqlash
    const [verificationCode, setVerificationCode] = useState("")
    // ok: true shows the notice as a success, otherwise as a warning.
    const [notice, setNotice] = useState({ text: "", ok: false })
    const [loading, setLoading] = useState(false)
    const [acceptedPolicies, setAcceptedPolicies] = useState(false)
    const navigate = useNavigate()
    const location = useLocation()

    const showNotice = (text, ok = false) => setNotice({ text, ok })

    const handleGoogleSuccess = async (credential) => {
        showNotice("")

        if (!acceptedPolicies) {
            showNotice(t("auth.register.error.policiesGoogle"))
            return
        }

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
            navigate("/")
            return
        }

        setLoading(false)
        showNotice(result?.msg || t("auth.register.error.googleFailed"))
    }

    // 1-QADAM: Emailga kod yuborishni so'rash
    const requestVerification = async (e) => {
        e.preventDefault()
        showNotice("")

        // Maydonlarni to'liqligini tekshirish
        for (const key in form) {
            if (!form[key]) {
                showNotice(t("auth.register.error.fillAll"))
                return
            }
        }

        // Parollar mosligini tekshirish
        if (form.password !== form.confirm_password) {
            showNotice(t("auth.error.passwordMismatch"))
            return
        }

        if (!acceptedPolicies) {
            showNotice(t("auth.register.error.policies"))
            return
        }

        setLoading(true)

        const result = await api("/register/send-code", {
            method: "POST",
            body: {
                username: form.username,
                email: form.email,
                password: form.password,
                first_name: form.first_name,
                last_name: form.last_name,
                birthday: form.birthday
            }
        })

        setLoading(false)

        if (result?.msg === "ok") {
            showNotice(t("auth.register.codeSent"), true)
            setStep(2) // Ikkinchi bosqichga o'tish
        } else {
            showNotice(result?.msg || t("auth.register.error.sendFailed"))
        }
    }

    // 2-QADAM: Kodni tasdiqlab ro'yxatdan o'tishni yakunlash
    const confirmVerification = async (e) => {
        e.preventDefault()
        showNotice("")

        if (verificationCode.length !== 6) {
            showNotice(t("auth.error.codeIncomplete"))
            return
        }

        setLoading(true)

        const result = await api("/register/verify", {
            method: "POST",
            body: {
                email: form.email,
                code: verificationCode
            }
        })

        setLoading(false)

        if (result?.msg === "ok") {
            showNotice(t("auth.register.success"), true)
            setTimeout(() => navigate("/login", { state: location.state }), 1500)
        } else {
            showNotice(result?.msg || t("auth.register.error.verifyFailed"))
        }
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
                    <h1 className="hero-title">{t("auth.register.heroTitle")}</h1>
                    <p className="hero-text">
                        {t("auth.register.heroText")}
                    </p>
                    <div className="hero-points">
                        <div className="hero-point">{t("auth.register.point1")}</div>
                        <div className="hero-point">{t("auth.register.point2")}</div>
                        <div className="hero-point">{t("auth.register.point3")}</div>
                    </div>
                </div>
            </section>

            <section className="auth-hero">
                <div className="auth-card">
                    <LanguageSwitcher compact className="auth-lang" />
                    <h2 style={{ marginTop: 0 }}>{t("auth.register.title")}</h2>
                    <p className="muted" style={{ marginTop: 0 }}>
                        {step === 1 ? t("auth.register.subtitleDetails") : t("auth.register.subtitleCode")}
                    </p>

                    {notice.text && (
                        <div className={notice.ok ? "notice ok" : "notice warn"} style={{ marginBottom: 14 }}>
                            {notice.text}
                        </div>
                    )}

                    {step === 1 ? (
                        /* --- 1-QADAM: REGISTRATSIYA ANKETASI --- */
                        <form className="form" onSubmit={requestVerification}>
                            <div className="form-row">
                                <input
                                    className="input"
                                    placeholder={t("auth.register.firstName")}
                                    value={form.first_name}
                                    onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                                    required
                                />
                                <input
                                    className="input"
                                    placeholder={t("auth.register.lastName")}
                                    value={form.last_name}
                                    onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                                    required
                                />
                            </div>

                            <input
                                className="input"
                                type="date"
                                placeholder={t("auth.register.birthday")}
                                value={form.birthday}
                                onChange={(e) => setForm({ ...form, birthday: e.target.value })}
                                required
                            />

                            <input
                                className="input"
                                placeholder={t("auth.register.username")}
                                value={form.username}
                                onChange={(e) => setForm({ ...form, username: e.target.value })}
                                required
                            />

                            <input
                                className="input"
                                type="email"
                                placeholder={t("auth.emailPlaceholder")}
                                value={form.email}
                                onChange={(e) => setForm({ ...form, email: e.target.value })}
                                required
                            />

                            <div className="form-row">
                                <input
                                    className="input"
                                    type="password"
                                    placeholder={t("auth.passwordPlaceholder")}
                                    value={form.password}
                                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                                    required
                                />
                                <input
                                    className="input"
                                    type="password"
                                    placeholder={t("auth.register.confirmPassword")}
                                    value={form.confirm_password}
                                    onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                                    required
                                />
                            </div>

                            <label className="policy-check">
                                <input
                                    type="checkbox"
                                    checked={acceptedPolicies}
                                    onChange={(e) => setAcceptedPolicies(e.target.checked)}
                                />
                                <span>
                                    {withLinks(t("auth.register.policyCheck"), {
                                        terms: <Link className="link" to="/terms">{t("auth.register.policyCheckTerms")}</Link>,
                                        privacy: <Link className="link" to="/privacy">{t("auth.register.policyCheckPrivacy")}</Link>
                                    })}
                                </span>
                            </label>

                            <div style={{ textAlign: "center", marginTop: 16 }}>
                                <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>{t("auth.register.withGoogle")}</div>
                                <GoogleAuthButton onSuccess={handleGoogleSuccess} disabled={loading} />
                                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                                    {t("auth.register.googleNoCode")}
                                </div>
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0 2px" }}>
                                <div style={{ flex: 1, height: 1, background: "var(--border, #e5e7eb)" }} />
                                <span className="muted" style={{ fontSize: 12 }}>{t("auth.register.orEmail")}</span>
                                <div style={{ flex: 1, height: 1, background: "var(--border, #e5e7eb)" }} />
                            </div>

                            <button className="btn btn-primary" disabled={loading}>
                                {loading ? t("auth.sending") : t("auth.register.getCode")}
                            </button>
                        </form>
                    ) : (
                        /* --- 2-QADAM: 6 XONALI KODNI TASDIQLASH --- */
                        <form className="form" onSubmit={confirmVerification}>
                            <div style={{ textAlign: "center", marginBottom: 10 }}>
                                <p style={{ fontSize: 13 }} className="muted">
                                    {t("auth.register.codeSentTo")} <strong className="register-email">{form.email}</strong>
                                </p>
                            </div>
                            <input
                                className="input"
                                type="text"
                                maxLength="6"
                                placeholder={t("auth.register.codePlaceholder")}
                                style={{ textAlign: "center", fontSize: 22, letterSpacing: 6, fontWeight: 800 }}
                                value={verificationCode}
                                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                                required
                            />

                            <button className="btn btn-success" disabled={loading}>
                                {loading ? t("auth.register.confirming") : t("auth.register.confirm")}
                            </button>
                            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                                {t("auth.register.back")}
                            </button>
                        </form>
                    )}

                    <p style={{ marginTop: 16 }}>
                        {t("auth.register.haveAccount")} <Link className="link" to="/login">{t("auth.register.signInLink")}</Link>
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