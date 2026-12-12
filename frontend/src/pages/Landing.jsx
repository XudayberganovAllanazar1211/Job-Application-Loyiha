import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import BrandLogo from "../components/BrandLogo"
import LanguageSwitcher from "../components/LanguageSwitcher"
import { t } from "../i18n/index.js"
import { toggleNewYear, useNewYear } from "../newYear"

export default function Landing() {
    const [theme, setTheme] = useState(() => localStorage.getItem("finjob-theme") || "light")
    const newYear = useNewYear()

    useEffect(() => {
        document.documentElement.dataset.theme = theme
        localStorage.setItem("finjob-theme", theme)
    }, [theme])

    return (
        <div className="landing-page">
            <header className="landing-header">
                <Link to="/" className="landing-brand" aria-label={t("landing.brandAria")}>
                    <span className="landing-brand-mark"><BrandLogo size={42} /></span>
                    <span className="landing-brand-copy">
                        <strong>FinJob</strong>
                        <small>{t("landing.brandTagline")}</small>
                    </span>
                </Link>

                <nav className="landing-nav" aria-label={t("landing.nav.aria")}>
                    <a href="#for-everyone">{t("landing.nav.forWhom")}</a>
                    <a href="#how-it-works">{t("landing.nav.howItWorks")}</a>
                    <a href="#community-rules">{t("landing.nav.rules")}</a>
                </nav>

                <div className="landing-header-actions">
                    <LanguageSwitcher compact className="landing-lang" />
                    <button
                        type="button"
                        className="landing-theme-toggle landing-newyear-toggle"
                        aria-pressed={newYear}
                        title={newYear ? t("common.newYear.turnOff") : t("common.newYear.turnOn")}
                        aria-label={newYear ? t("common.newYear.turnOff") : t("common.newYear.turnOn")}
                        onClick={toggleNewYear}
                    >
                        🎄
                    </button>
                    <button
                        type="button"
                        className="landing-theme-toggle"
                        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                    >
                        {theme === "dark" ? t("landing.theme.light") : t("landing.theme.dark")}
                    </button>
                    <Link to="/login" className="landing-login-link">{t("landing.signIn")}</Link>
                    <Link to="/register" className="landing-register-link">{t("landing.createAccount")}</Link>
                </div>
            </header>

            <main className="landing-main">
                <section className="landing-hero">
                    <div className="landing-hero-copy">
                        <span className="landing-eyebrow">{t("landing.hero.eyebrow")}</span>
                        <h1>{t("landing.hero.title")}</h1>
                        <p>
                            {t("landing.hero.text")}
                        </p>
                        <div className="landing-hero-actions">
                            <Link to="/register" className="landing-primary-action">{t("landing.hero.primary")}</Link>
                            <Link to="/jobs" className="landing-secondary-action">{t("landing.hero.secondary")}</Link>
                        </div>
                        <div className="landing-guest-note">
                            <span className="landing-note-dot" />
                            {t("landing.hero.guestNote")}
                        </div>
                    </div>

                    <div className="landing-preview" aria-label={t("landing.preview.aria")}>
                        <div className="landing-preview-top">
                            <span className="landing-preview-brand"><i><BrandLogo size={26} /></i> FinJob</span>
                            <span className="landing-preview-status">{t("landing.preview.status")}</span>
                        </div>
                        <div className="landing-preview-heading">
                            <span className="landing-preview-label">{t("landing.preview.label")}</span>
                            <strong>{t("landing.preview.title")}</strong>
                            <small>{t("landing.preview.subtitle")}</small>
                        </div>
                        <div className="landing-preview-step">
                            <span className="landing-preview-number">01</span>
                            <span><strong>{t("landing.preview.step1.title")}</strong><small>{t("landing.preview.step1.text")}</small></span>
                            <b>01</b>
                        </div>
                        <div className="landing-preview-step">
                            <span className="landing-preview-number">02</span>
                            <span><strong>{t("landing.preview.step2.title")}</strong><small>{t("landing.preview.step2.text")}</small></span>
                            <b>02</b>
                        </div>
                        <div className="landing-preview-step">
                            <span className="landing-preview-number">03</span>
                            <span><strong>{t("landing.preview.step3.title")}</strong><small>{t("landing.preview.step3.text")}</small></span>
                            <b>03</b>
                        </div>
                        <div className="landing-preview-footer">
                            <span>FinJob</span>
                            <span>{t("landing.preview.footer")}</span>
                        </div>
                    </div>
                </section>

                <section className="landing-section" id="for-everyone">
                    <div className="landing-section-heading">
                        <span className="landing-eyebrow">{t("landing.audience.eyebrow")}</span>
                        <h2>{t("landing.audience.title")}</h2>
                        <p>{t("landing.audience.text")}</p>
                    </div>
                    <div className="landing-audience-grid">
                        <article className="landing-audience-card">
                            <span className="landing-card-index">{t("landing.audience.client.index")}</span>
                            <h3>{t("landing.audience.client.title")}</h3>
                            <p>{t("landing.audience.client.text")}</p>
                            <Link to="/create">{t("landing.audience.client.link")} <span aria-hidden="true">→</span></Link>
                        </article>
                        <article className="landing-audience-card landing-audience-card-blue">
                            <span className="landing-card-index">{t("landing.audience.pro.index")}</span>
                            <h3>{t("landing.audience.pro.title")}</h3>
                            <p>{t("landing.audience.pro.text")}</p>
                            <Link to="/jobs">{t("landing.audience.pro.link")} <span aria-hidden="true">→</span></Link>
                        </article>
                    </div>
                </section>

                <section className="landing-section landing-process" id="how-it-works">
                    <div className="landing-section-heading">
                        <span className="landing-eyebrow">{t("landing.process.eyebrow")}</span>
                        <h2>{t("landing.process.title")}</h2>
                    </div>
                    <div className="landing-process-grid">
                        <article><span>01</span><h3>{t("landing.process.step1.title")}</h3><p>{t("landing.process.step1.text")}</p></article>
                        <article><span>02</span><h3>{t("landing.process.step2.title")}</h3><p>{t("landing.process.step2.text")}</p></article>
                        <article><span>03</span><h3>{t("landing.process.step3.title")}</h3><p>{t("landing.process.step3.text")}</p></article>
                    </div>
                </section>

                <section className="landing-section" id="community-rules">
                    <div className="landing-section-heading">
                        <span className="landing-eyebrow">{t("landing.rules.eyebrow")}</span>
                        <h2>{t("landing.rules.title")}</h2>
                        <p>{t("landing.rules.text")}</p>
                    </div>
                    <div className="landing-audience-grid">
                        <article className="landing-audience-card">
                            <span className="landing-card-index">{t("landing.rules.honesty.index")}</span>
                            <h3>{t("landing.rules.honesty.title")}</h3>
                            <p>{t("landing.rules.honesty.text")}</p>
                        </article>
                        <article className="landing-audience-card">
                            <span className="landing-card-index">{t("landing.rules.respect.index")}</span>
                            <h3>{t("landing.rules.respect.title")}</h3>
                            <p>{t("landing.rules.respect.text")}</p>
                        </article>
                        <article className="landing-audience-card">
                            <span className="landing-card-index">{t("landing.rules.safety.index")}</span>
                            <h3>{t("landing.rules.safety.title")}</h3>
                            <p>{t("landing.rules.safety.text")}</p>
                        </article>
                        <article className="landing-audience-card">
                            <span className="landing-card-index">{t("landing.rules.fairness.index")}</span>
                            <h3>{t("landing.rules.fairness.title")}</h3>
                            <p>{t("landing.rules.fairness.text")}</p>
                        </article>
                    </div>
                </section>

                <section className="landing-final-cta">
                    <div>
                        <span className="landing-eyebrow">{t("landing.cta.eyebrow")}</span>
                        <h2>{t("landing.cta.title")}</h2>
                        <p>{t("landing.cta.text")}</p>
                    </div>
                    <Link to="/register" className="landing-primary-action">{t("landing.cta.button")}</Link>
                </section>
            </main>

            <footer className="landing-footer">
                <Link to="/" className="landing-footer-brand">FinJob</Link>
                <span>{t("landing.footer.tagline")}</span>
                <div>
                    <Link to="/faq">{t("landing.footer.faq")}</Link>
                    <Link to="/terms">{t("landing.footer.terms")}</Link>
                    <Link to="/privacy">{t("landing.footer.privacy")}</Link>
                    <Link to="/community-rules">{t("landing.footer.rules")}</Link>
                </div>
            </footer>
        </div>
    )
}
