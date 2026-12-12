import { Link } from "react-router-dom"
import { t } from "../i18n/index.js"

export default function CommunityRules() {
    return (
        <div className="legal-page">
            <div className="legal-shell">
                <div className="legal-top">
                    <Link className="legal-brand" to="/">FinJob</Link>
                    <Link className="link" to="/">{t("legal.backHome")}</Link>
                </div>
                <article className="legal-card">
                    <span className="legal-eyebrow">{t("legal.rules.eyebrow")}</span>
                    <h1>{t("legal.rules.title")}</h1>
                    <p className="legal-updated">{t("legal.effectiveDate")}</p>
                    <p>{t("legal.rules.intro")}</p>
                    <h2>{t("legal.rules.s1.title")}</h2>
                    <p>{t("legal.rules.s1.text")}</p>
                    <h2>{t("legal.rules.s2.title")}</h2>
                    <p>{t("legal.rules.s2.text")}</p>
                    <h2>{t("legal.rules.s3.title")}</h2>
                    <p>{t("legal.rules.s3.text")}</p>
                    <h2>{t("legal.rules.s4.title")}</h2>
                    <p>{t("legal.rules.s4.text")}</p>
                    <h2>{t("legal.rules.s5.title")}</h2>
                    <p>{t("legal.rules.s5.text")}</p>
                    <h2>{t("legal.rules.s6.title")}</h2>
                    <p>{t("legal.rules.s6.text")}</p>
                    <h2>{t("legal.rules.s7.title")}</h2>
                    <p>{t("legal.rules.s7.text")}</p>
                    <h2>{t("legal.rules.s8.title")}</h2>
                    <p>{t("legal.rules.s8.text")}</p>
                    <div className="legal-note">{t("legal.rules.note")}</div>
                </article>
            </div>
        </div>
    )
}
