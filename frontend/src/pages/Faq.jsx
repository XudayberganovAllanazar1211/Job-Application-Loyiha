import { Fragment } from "react"
import { Link } from "react-router-dom"
import { t } from "../i18n/index.js"

// Translation keys only: t() runs during render, so the page follows a language switch.
const sections = [
    {
        id: "general",
        titleKey: "legal.faq.general.title",
        items: [
            { id: "whatIs", qKey: "legal.faq.general.whatIs.q", aKey: "legal.faq.general.whatIs.a" },
            { id: "isFree", qKey: "legal.faq.general.isFree.q", aKey: "legal.faq.general.isFree.a" },
            { id: "forgotPassword", qKey: "legal.faq.general.forgotPassword.q", aKey: "legal.faq.general.forgotPassword.a" }
        ]
    },
    {
        id: "jobs",
        titleKey: "legal.faq.jobs.title",
        items: [
            { id: "post", qKey: "legal.faq.jobs.post.q", aKey: "legal.faq.jobs.post.a" },
            { id: "offer", qKey: "legal.faq.jobs.offer.q", aKey: "legal.faq.jobs.offer.a" },
            { id: "edit", qKey: "legal.faq.jobs.edit.q", aKey: "legal.faq.jobs.edit.a" },
            { id: "deadline", qKey: "legal.faq.jobs.deadline.q", aKey: "legal.faq.jobs.deadline.a" }
        ]
    },
    {
        id: "payments",
        titleKey: "legal.faq.payments.title",
        items: [
            { id: "how", qKey: "legal.faq.payments.how.q", aKey: "legal.faq.payments.how.a" },
            { id: "fee", qKey: "legal.faq.payments.fee.q", aKey: "legal.faq.payments.fee.a" },
            { id: "refund", qKey: "legal.faq.payments.refund.q", aKey: "legal.faq.payments.refund.a" },
            { id: "history", qKey: "legal.faq.payments.history.q", aKey: "legal.faq.payments.history.a" }
        ]
    },
    {
        id: "safety",
        titleKey: "legal.faq.safety.title",
        items: [
            { id: "report", qKey: "legal.faq.safety.report.q", aKey: "legal.faq.safety.report.a" },
            { id: "appeal", qKey: "legal.faq.safety.appeal.q", aKey: "legal.faq.safety.appeal.a" },
            { id: "rating", qKey: "legal.faq.safety.rating.q", aKey: "legal.faq.safety.rating.a" }
        ]
    }
]

// Puts links into a translated sentence: "{rules}" in the text becomes links.rules.
// Word order differs between languages, so the sentence stays one translation.
function withLinks(text, links) {
    return text.split(/(\{\w+\})/).map((part, index) => {
        const link = links[part.slice(1, -1)]
        return part.startsWith("{") && link ? <Fragment key={index}>{link}</Fragment> : part
    })
}

export default function Faq() {
    return (
        <div className="legal-page">
            <div className="legal-shell">
                <div className="legal-top">
                    <Link className="legal-brand" to="/">FinJob</Link>
                    <Link className="link" to="/">{t("legal.backHome")}</Link>
                </div>
                <article className="legal-card faq-card">
                    <span className="legal-eyebrow">{t("legal.faq.eyebrow")}</span>
                    <h1>{t("legal.faq.title")}</h1>
                    <p className="faq-intro">{t("legal.faq.intro")}</p>

                    {sections.map((section) => (
                        <section key={section.id} className="faq-section">
                            <h2>{t(section.titleKey)}</h2>
                            {section.items.map((item) => (
                                <details key={item.id} className="faq-item">
                                    <summary>{t(item.qKey)}</summary>
                                    <p>{t(item.aKey)}</p>
                                </details>
                            ))}
                        </section>
                    ))}

                    <div className="legal-note">
                        {withLinks(t("legal.faq.footer"), {
                            rules: <Link className="link" to="/community-rules">{t("legal.faq.footerRules")}</Link>,
                            terms: <Link className="link" to="/terms">{t("legal.faq.footerTerms")}</Link>,
                            privacy: <Link className="link" to="/privacy">{t("legal.faq.footerPrivacy")}</Link>
                        })}
                    </div>
                </article>
            </div>
        </div>
    )
}
