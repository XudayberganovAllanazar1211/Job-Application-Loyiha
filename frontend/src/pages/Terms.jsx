import { Link } from "react-router-dom"
import { t } from "../i18n/index.js"

export default function Terms() {
    return (
        <div className="legal-page">
            <div className="legal-shell">
                <div className="legal-top">
                    <Link className="legal-brand" to="/">FinJob</Link>
                    <Link className="link" to="/">{t("legal.backHome")}</Link>
                </div>
                <article className="legal-card">
                    <span className="legal-eyebrow">{t("legal.terms.eyebrow")}</span>
                    <h1>{t("legal.terms.title")}</h1>
                    <p className="legal-updated">{t("legal.effectiveDate")}</p>
                    <p>{t("legal.terms.intro")}</p>
                    <h2>{t("legal.terms.s1.title")}</h2>
                    <p>{t("legal.terms.s1.text")}</p>
                    <h2>{t("legal.terms.s2.title")}</h2>
                    <p>{t("legal.terms.s2.text")}</p>
                    <h2>{t("legal.terms.s3.title")}</h2>
                    <p>{t("legal.terms.s3.text")}</p>
                    <h2>{t("legal.terms.s4.title")}</h2>
                    <p>{t("legal.terms.s4.text")}</p>
                    <h2>{t("legal.terms.s5.title")}</h2>
                    <p>{t("legal.terms.s5.text")}</p>
                    <h2>{t("legal.terms.s6.title")}</h2>
                    <p>{t("legal.terms.s6.text")}</p>
                    <h2>{t("legal.terms.s7.title")}</h2>
                    <p>{t("legal.terms.s7.text")}</p>
                    <h2>{t("legal.terms.s8.title")}</h2>
                    <p>{t("legal.terms.s8.text")}</p>
                    <h2>{t("legal.terms.s9.title")}</h2>
                    <p>{t("legal.terms.s9.text")}</p>
                    <h2>{t("legal.terms.s10.title")}</h2>
                    <p>{t("legal.terms.s10.text")}</p>
                    <div className="legal-note">{t("legal.terms.note")}</div>
                </article>
            </div>
        </div>
    )
}
