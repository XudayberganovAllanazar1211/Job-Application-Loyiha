// Pure helpers that turn jobs / profile / conversations into dashboard content.
import { daysUntil } from "../deadline.js"

const WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"]
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]

export function greeting(hour) {
    if (hour >= 5 && hour < 12) return "Xayrli tong"
    if (hour >= 12 && hour < 18) return "Xayrli kun"
    if (hour >= 18 && hour < 23) return "Xayrli kech"
    return "Xayrli tun"
}

export function todayLabel(date = new Date()) {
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
        const title = job.title || `Ish #${job.id}`
        const state = status(job)

        if (isOwner && state === "payment_pending") {
            todos.push({ key: `pay-${job.id}`, tone: "urgent", icon: "💳", text: `“${title}” uchun to‘lovni amalga oshiring`, hint: "Bajaruvchi to‘lovni kutmoqda", action: "To‘lash", to: `/payments/job/${job.id}` })
        }
        if ((isOwner || isWorker) && state === "accepted") {
            const mineDone = isOwner ? job.owner_finished : job.worker_finished
            const otherDone = isOwner ? job.worker_finished : job.owner_finished
            if (!mineDone && otherDone) {
                todos.push({ key: `confirm-${job.id}`, tone: "urgent", icon: "✅", text: `“${title}”: ikkinchi tomon yakunladi`, hint: "Ish tugagan bo‘lsa, siz ham tasdiqlang", action: "Tasdiqlash", to: `/jobs?job=${job.id}` })
            } else if (!mineDone) {
                todos.push({ key: `finish-${job.id}`, tone: "normal", icon: "🛠", text: `“${title}” jarayonda`, hint: "Ish tugagach «Yakunlash»ni bosing", action: "Ochish", to: `/jobs?job=${job.id}` })
            }
        }
        if (isOwner && state === "active") {
            const proposals = Number(job.proposal_count || 0)
            if (proposals > 0) {
                todos.push({ key: `props-${job.id}`, tone: "attention", icon: "📨", text: `“${title}” uchun ${proposals} ta taklif`, hint: "Takliflarni ko‘rib chiqing va bajaruvchini tanlang", action: "Ko‘rish", to: `/jobs?job=${job.id}` })
            }
            const days = daysUntil(job.deadline)
            if (job.is_expired || (days !== null && days < 0)) {
                todos.push({ key: `expired-${job.id}`, tone: "urgent", icon: "⏳", text: `“${title}” muddati o‘tgan`, hint: "E’lon boshqalarga ko‘rinmayapti — muddatni yangilang", action: "Yangilash", to: `/jobs/${job.id}/edit` })
            } else if (days !== null && days <= 2 && proposals === 0) {
                todos.push({ key: `soon-${job.id}`, tone: "attention", icon: "⏳", text: `“${title}” muddati ${days === 0 ? "bugun" : `${days} kunda`} tugaydi`, hint: "Hali taklif yo‘q — muddatni uzaytirishni o‘ylab ko‘ring", action: "Tahrirlash", to: `/jobs/${job.id}/edit` })
            }
        }
        if ((isOwner || isWorker) && state === "finished" && job.rated_by_me === false) {
            todos.push({ key: `rate-${job.id}`, tone: "normal", icon: "★", text: `“${title}” uchun baho qoldiring`, hint: isOwner ? "Bajaruvchini baholang" : "Buyurtmachini baholang", action: "Baholash", to: `/rating/${job.id}` })
        }
    })
    conversations.forEach((item) => {
        const unread = Number(item.unread || 0)
        if (!unread) return
        const name = item.other_name || (item.other_username ? `@${item.other_username}` : "Foydalanuvchi")
        todos.push({ key: `chat-${item.job_id}`, tone: "attention", icon: "💬", text: `${name}: ${unread} ta yangi xabar`, hint: item.title || "", action: "Javob berish", to: `/chat/${item.job_id}` })
    })
    const order = { urgent: 0, attention: 1, normal: 2 }
    return todos.sort((a, b) => order[a.tone] - order[b.tone])
}

// How complete the profile is, and what is missing.
export function profileCompleteness(profile) {
    if (!profile) return { percent: 0, missing: [] }
    const skills = Array.isArray(profile.skills) ? profile.skills : String(profile.skills || "").split(",").map((item) => item.trim()).filter(Boolean)
    const checks = [
        { key: "name", label: "Ism va familiya", done: Boolean(String(profile.first_name || "").trim() && String(profile.last_name || "").trim()) },
        { key: "avatar", label: "Profil rasmi", done: Boolean(profile.avatar_url) },
        { key: "bio", label: "O‘zingiz haqingizda (20+ belgi)", done: String(profile.bio || "").trim().length >= 20 },
        { key: "skills", label: "Ko‘nikmalar", done: skills.length > 0 },
        { key: "portfolio", label: "Portfolio namunasi", done: Array.isArray(profile.portfolio) && profile.portfolio.length > 0 }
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
        { key: "profile", label: "Profilingizni to‘ldiring", hint: "Rasm, bio va ko‘nikmalar ishonch uyg‘otadi", done: profilePercent >= 100, to: "/profile" },
        { key: "post", label: "Birinchi e’loningizni joylang", hint: "Vazifani yozing — mutaxassislar taklif yuboradi", done: jobs.some((job) => String(job.user_id) === me), to: "/create" },
        { key: "work", label: "Birinchi ishni oling", hint: "Ochiq e’lonlarga taklif yuboring", done: jobs.some((job) => String(job.worker_id) === me), to: "/jobs" },
        { key: "rate", label: "Birinchi bahoni qoldiring", hint: "Yakunlangan ish uchun hamkoringizni baholang", done: jobs.some((job) => job.rated_by_me === true), to: "/jobs" }
    ]
}

const TX_TYPES = {
    payme_deposit: { label: "Hamyon to‘ldirildi", icon: "⬇" },
    admin_topup: { label: "Balans qo‘shildi", icon: "⬇" },
    payment_hold: { label: "Ish uchun to‘lov", icon: "🔒" },
    payment_release: { label: "Ish haqi tushdi", icon: "✓" },
    payment_refund: { label: "To‘lov qaytarildi", icon: "↩" },
    withdrawal: { label: "Pul yechildi", icon: "⬆" }
}

// Label, icon and direction for a wallet transaction row.
export function describeTransaction(tx) {
    const known = TX_TYPES[tx?.type] || { label: "Hamyon amali", icon: "•" }
    const amount = Number(tx?.amount || 0)
    return { ...known, amount, incoming: amount > 0 }
}
