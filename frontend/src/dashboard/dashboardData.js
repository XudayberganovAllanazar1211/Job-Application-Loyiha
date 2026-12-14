// Pure helpers that turn jobs / profile / conversations into dashboard content.
import { daysUntil } from "../deadline.js"
import { getLanguage, getLocale, t } from "../i18n/index.js"

const WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"]
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]

export function greeting(hour) {
    if (hour >= 5 && hour < 12) return t("dashboard.greeting.morning")
    if (hour >= 12 && hour < 18) return t("dashboard.greeting.day")
    if (hour >= 18 && hour < 23) return t("dashboard.greeting.evening")
    return t("dashboard.greeting.night")
}

// Uzbek keeps the hand-written "5-mart, payshanba"; Russian and English use Intl.
export function todayLabel(date = new Date()) {
    if (getLanguage() !== "uz") {
        const text = date.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" })
        return text.charAt(0).toUpperCase() + text.slice(1)
    }
    return `${date.getDate()}-${MONTHS[date.getMonth()]}, ${WEEKDAYS[date.getDay()]}`
}

const status = (job) => String(job?.status || "").trim().toLowerCase()

// Splits the jobs list into the groups the dashboard shows.
export function groupMyJobs(jobs, userId) {
    const me = String(userId ?? "")
    const mine = jobs.filter((job) => String(job.user_id) === me)
    const working = jobs.filter((job) => String(job.worker_id) === me)
    const participating = jobs.filter((job) => String(job.user_id) === me || String(job.worker_id) === me)
    return {
        posted: mine.filter((job) => status(job) === "active"),
        inProgress: participating.filter((job) => ["payment_pending", "accepted", "pending_finish"].includes(status(job))),
        finished: participating.filter((job) => status(job) === "finished"),
        working,
        all: participating
    }
}

// Things that need the user's attention, most urgent first.
export function buildTodos(jobs, userId, conversations = []) {
    const me = String(userId ?? "")
    const todos = []
    jobs.forEach((job) => {
        const isOwner = String(job.user_id) === me
        const isWorker = String(job.worker_id) === me
        const title = job.title || t("dashboard.todo.untitled", { id: job.id })
        const state = status(job)

        if (isOwner && state === "payment_pending") {
            todos.push({ key: `pay-${job.id}`, tone: "urgent", icon: "card", text: t("dashboard.todo.pay.text", { title }), hint: t("dashboard.todo.pay.hint"), action: t("dashboard.todo.pay.action"), to: `/payments/job/${job.id}` })
        }
        if ((isOwner || isWorker) && state === "accepted") {
            const mineDone = isOwner ? job.owner_finished : job.worker_finished
            const otherDone = isOwner ? job.worker_finished : job.owner_finished
            if (!mineDone && otherDone) {
                todos.push({ key: `confirm-${job.id}`, tone: "urgent", icon: "check", text: t("dashboard.todo.confirm.text", { title }), hint: t("dashboard.todo.confirm.hint"), action: t("dashboard.todo.confirm.action"), to: `/jobs?job=${job.id}` })
            } else if (!mineDone) {
                todos.push({ key: `finish-${job.id}`, tone: "normal", icon: "tool", text: t("dashboard.todo.finish.text", { title }), hint: t("dashboard.todo.finish.hint"), action: t("dashboard.todo.finish.action"), to: `/jobs?job=${job.id}` })
            }
        }
        if (isOwner && state === "active") {
            const proposals = Number(job.proposal_count || 0)
            if (proposals > 0) {
                todos.push({ key: `props-${job.id}`, tone: "attention", icon: "inbox", text: t("dashboard.todo.offers.text", { title, count: proposals }), hint: t("dashboard.todo.offers.hint"), action: t("dashboard.todo.offers.action"), to: `/jobs?job=${job.id}` })
            }
            const days = daysUntil(job.deadline)
            if (job.is_expired || (days !== null && days < 0)) {
                todos.push({ key: `expired-${job.id}`, tone: "urgent", icon: "hourglass", text: t("dashboard.todo.expired.text", { title }), hint: t("dashboard.todo.expired.hint"), action: t("dashboard.todo.expired.action"), to: `/jobs/${job.id}/edit` })
            } else if (days !== null && days <= 2 && proposals === 0) {
                const text = days === 0 ? t("dashboard.todo.soon.today", { title }) : t("dashboard.todo.soon.days", { title, count: days })
                todos.push({ key: `soon-${job.id}`, tone: "attention", icon: "hourglass", text, hint: t("dashboard.todo.soon.hint"), action: t("dashboard.todo.soon.action"), to: `/jobs/${job.id}/edit` })
            }
        }
        if ((isOwner || isWorker) && state === "finished" && job.rated_by_me === false) {
            todos.push({ key: `rate-${job.id}`, tone: "normal", icon: "star", text: t("dashboard.todo.rate.text", { title }), hint: t(isOwner ? "dashboard.todo.rate.hintWorker" : "dashboard.todo.rate.hintClient"), action: t("dashboard.todo.rate.action"), to: `/rating/${job.id}` })
        }
    })
    conversations.forEach((item) => {
        const unread = Number(item.unread || 0)
        if (!unread) return
        const name = item.other_name || (item.other_username ? `@${item.other_username}` : t("dashboard.someone"))
        todos.push({ key: `chat-${item.job_id}`, tone: "attention", icon: "chat", text: t("dashboard.todo.chat.text", { name, count: unread }), hint: item.title || "", action: t("dashboard.todo.chat.action"), to: `/chat/${item.job_id}` })
    })
    const order = { urgent: 0, attention: 1, normal: 2 }
    return todos.sort((a, b) => order[a.tone] - order[b.tone])
}

// How complete the profile is, and what is missing.
export function profileCompleteness(profile) {
    if (!profile) return { percent: 0, missing: [] }
    const skills = Array.isArray(profile.skills) ? profile.skills : String(profile.skills || "").split(",").map((item) => item.trim()).filter(Boolean)
    const checks = [
        { key: "name", label: t("dashboard.profile.part.name"), done: Boolean(String(profile.first_name || "").trim() && String(profile.last_name || "").trim()) },
        { key: "avatar", label: t("dashboard.profile.part.avatar"), done: Boolean(profile.avatar_url) },
        { key: "bio", label: t("dashboard.profile.part.bio"), done: String(profile.bio || "").trim().length >= 20 },
        { key: "skills", label: t("dashboard.profile.part.skills"), done: skills.length > 0 },
        { key: "portfolio", label: t("dashboard.profile.part.portfolio"), done: Array.isArray(profile.portfolio) && profile.portfolio.length > 0 }
    ]
    const done = checks.filter((item) => item.done).length
    return { percent: Math.round((done / checks.length) * 100), missing: checks.filter((item) => !item.done) }
}

// Open jobs from other people, best skill matches first, then newest.
export function suggestedJobs(jobs, userId, skills = [], limit = 4) {
    const me = String(userId ?? "")
    const wanted = skills.map((skill) => String(skill).toLowerCase().trim()).filter(Boolean)
    const created = (job) => new Date(String(job.created_at || "").replace(" ", "T")).getTime() || 0
    return jobs
        .filter((job) => status(job) === "active" && String(job.user_id) !== me && job.worker_id == null && !job.is_expired)
        .map((job) => {
            const text = `${job.service_name || ""} ${job.title || ""}`.toLowerCase()
            const score = wanted.filter((skill) => text.includes(skill)).length
            return { job, score }
        })
        .sort((a, b) => b.score - a.score || created(b.job) - created(a.job))
        .slice(0, limit)
}

// First steps for a new account; the card disappears when all are done.
export function gettingStarted(jobs, userId, profilePercent) {
    const me = String(userId ?? "")
    return [
        { key: "profile", label: t("dashboard.steps.profile.label"), hint: t("dashboard.steps.profile.hint"), done: profilePercent >= 100, to: "/profile" },
        { key: "post", label: t("dashboard.steps.post.label"), hint: t("dashboard.steps.post.hint"), done: jobs.some((job) => String(job.user_id) === me), to: "/create" },
        { key: "work", label: t("dashboard.steps.work.label"), hint: t("dashboard.steps.work.hint"), done: jobs.some((job) => String(job.worker_id) === me), to: "/jobs" },
        { key: "rate", label: t("dashboard.steps.rate.label"), hint: t("dashboard.steps.rate.hint"), done: jobs.some((job) => job.rated_by_me === true), to: "/jobs" }
    ]
}

const TX_TYPES = {
    payme_deposit: { labelKey: "dashboard.tx.deposit", icon: "arrowDown" },
    admin_topup: { labelKey: "dashboard.tx.adminTopup", icon: "arrowDown" },
    payment_hold: { labelKey: "dashboard.tx.hold", icon: "lock" },
    payment_release: { labelKey: "dashboard.tx.release", icon: "check" },
    payment_refund: { labelKey: "dashboard.tx.refund", icon: "undo" },
    withdrawal: { labelKey: "dashboard.tx.withdrawal", icon: "arrowUp" }
}

// Label, icon name (see components/Icon.jsx) and direction for a wallet transaction row.
export function describeTransaction(tx) {
    const known = TX_TYPES[tx?.type] || { labelKey: "dashboard.tx.other", icon: "dot" }
    const amount = Number(tx?.amount || 0)
    return { label: t(known.labelKey), icon: known.icon, amount, incoming: amount > 0 }
}
