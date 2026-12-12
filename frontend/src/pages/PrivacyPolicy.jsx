import { Link } from "react-router-dom"
import { t } from "../i18n/index.js"

export default function PrivacyPolicy() {
    return (
        <div className="legal-page">
            <div className="legal-shell">
                <div className="legal-top">
                    <Link className="legal-brand" to="/">FinJob</Link>
                    <Link className="link" to="/">{t("legal.backHome")}</Link>
                </div>
                <article className="legal-card">
                    <span className="legal-eyebrow">{t("legal.privacy.eyebrow")}</span>
                    <h1>{t("legal.privacy.title")}</h1>
                    <p className="legal-updated">{t("legal.effectiveDate")}</p>
                    <p>{t("legal.privacy.intro")}</p>
                    <h2>{t("legal.privacy.s1.title")}</h2>
                    <p>{t("legal.privacy.s1.text1")}</p>
                    <p>{t("legal.privacy.s1.text2")}</p>
                    <h2>{t("legal.privacy.s2.title")}</h2>
                    <p>{t("legal.privacy.s2.text1")}</p>
                    <p>{t("legal.privacy.s2.text2")}</p>
                    <h2>{t("legal.privacy.s3.title")}</h2>
                    <p>{t("legal.privacy.s3.text")}</p>
                    <h2>{t("legal.privacy.s4.title")}</h2>
                    <p>{t("legal.privacy.s4.text")}</p>
                    <h2>{t("legal.privacy.s5.title")}</h2>
                    <p>{t("legal.privacy.s5.text1")}</p>
                    <p>{t("legal.privacy.s5.text2")}</p>
                    <h2>{t("legal.privacy.s6.title")}</h2>
                    <p>{t("legal.privacy.s6.text")}</p>
                    <h2>{t("legal.privacy.s7.title")}</h2>
                    <p>{t("legal.privacy.s7.text")}</p>
                    <h2>{t("legal.privacy.s8.title")}</h2>
                    <p>{t("legal.privacy.s8.text")}</p>
                    <div className="legal-note">{t("legal.privacy.note")}</div>
                </article>
            </div>
        </div>
    )
}
