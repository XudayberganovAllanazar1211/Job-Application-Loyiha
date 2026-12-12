import { useEffect, useMemo, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import { api } from "../api"
import { t } from "../i18n/index.js"
import { statusLabel } from "../jobs/jobFormat"

export default function Rating() {
    const { jobId } = useParams()
    const location = useLocation()
    const navigate = useNavigate()
    const token = localStorage.getItem("token") || ""
    const me = JSON.parse(localStorage.getItem("user") || "null")
    const [job, setJob] = useState(location.state?.job || null)
    const [form, setForm] = useState({
        score: 5,
        comment: ""
    })
    const [notice, setNotice] = useState("")
    const [noticeOk, setNoticeOk] = useState(false)
    const [loading, setLoading] = useState(false)

    const myId = String(me?.id ?? "")
    // Whoever is not me on this job: the worker if I created it, otherwise the creator.
    const otherParty = job ? String(String(job.user_id) === myId ? job.worker_id ?? "" : job.user_id ?? "") : ""
    const toUser = otherParty && otherParty !== myId && otherParty !== "null" ? otherParty : ""

    useEffect(() => {
        const fetchJob = async () => {
            if (!job && jobId) {
                const jobData = await api(`/jobs/${jobId}`, { token })
                if (jobData?.ok === false && [403, 404].includes(Number(jobData.status))) {
                    navigate("/jobs", { replace: true })
                    return
                }
                if (jobData?.id) setJob(jobData)
            }
        }
        fetchJob()
    }, [jobId, job, token, navigate])

    const ready = useMemo(
        () =>
            job?.status === "finished" &&
            Number(form.score) >= 1 &&
            Number(form.score) <= 10 &&
            Boolean(toUser),
        [job, form, toUser]
    )

    const submit = async (e) => {
        e.preventDefault()
        setLoading(true)
        setNotice("")
        setNoticeOk(false)

        const result = await api("/rating", {
            method: "POST",
            body: {
                job_id: Number(jobId),
                to_user: Number(toUser),
                score: Number(form.score),
                comment: form.comment
            },
            token
        })

        setLoading(false)

        if (result?.msg === "ok") {
            setNoticeOk(true)
            setNotice(t("profile.rating.sent"))
            setTimeout(() => navigate("/jobs"), 1200)
            return
        }

        setNotice(result?.msg || t("profile.rating.sendFailed"))
    }

    return (
        <AppLayout
            title={t("profile.rating.title")}
            subtitle={t("profile.rating.subtitle")}
        >
            <div className="grid-2">
                <section className="card">
                    <h2>{t("profile.rating.heading")}</h2>
                    <p className="muted">{t("profile.rating.intro")}</p>

                    {notice && (
                        <div className={noticeOk ? "notice ok" : "notice warn"} style={{ marginBottom: 14 }}>
                            {notice}
                        </div>
                    )}

                    {job && job.status !== "finished" && (
                        <div className="notice warn" style={{ marginBottom: 14 }}>
                            {t("profile.rating.notFinished")}
                        </div>
                    )}

                    <form className="form" onSubmit={submit}>
                        <div>
                            <div className="helper" style={{ marginBottom: 8 }}>{t("profile.rating.score")}: <strong>{form.score} / 10</strong></div>
                            <input
                                type="range"
                                min="1"
                                max="10"
                                value={form.score}
                                onChange={(e) => setForm({ ...form, score: e.target.value })}
                                style={{ width: "100%" }}
                            />
                        </div>

                        <div>
                            <label className="helper" style={{ display: "block", marginBottom: 4 }}>{t("profile.rating.ratedUser")}</label>
                            <div className="input rating-user-field">
                                {job
                                    ? (String(job.worker_id) === String(me?.id)
                                        ? ([job.creator_first, job.creator_last].filter(Boolean).join(" ") || job.creator_username || t("profile.userFallback"))
                                        : ([job.worker_first, job.worker_last].filter(Boolean).join(" ") || job.worker_username || t("profile.userFallback")))
                                    : t("profile.rating.jobLoading")}
                            </div>
                        </div>

                        <div>
                            <label className="helper" style={{ display: "block", marginBottom: 4 }}>{t("profile.rating.comment")}</label>
                            <textarea
                                className="textarea"
                                placeholder={t("profile.rating.commentPlaceholder")}
                                value={form.comment}
                                onChange={(e) => setForm({ ...form, comment: e.target.value })}
                            />
                        </div>

                        <div className="actions">
                            <button className="btn btn-primary" disabled={!ready || loading}>
                                {loading ? t("profile.rating.sending") : t("profile.rating.send")}
                            </button>
                            <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
                                {t("profile.back")}
                            </button>
                        </div>
                    </form>
                </section>

                <aside className="card">
                    <h3>{t("profile.rating.jobInfo")}</h3>
                    <div className="chip-row">
                        <span className="chip">{t("profile.rating.jobNumber", { id: jobId })}</span>
                        {job && <span className="chip">{t("profile.rating.jobTitle", { title: job.title })}</span>}
                        {job?.status && <span className="chip">{t("profile.rating.jobStatus", { status: statusLabel(job.status) })}</span>}
                    </div>
                    <div className="empty-state" style={{ marginTop: 16 }}>
                        {job
                            ? t("profile.rating.forJob", { title: job.title })
                            : t("profile.rating.jobAutoLinked")}
                    </div>
                </aside>
            </div>
        </AppLayout>
    )
}
