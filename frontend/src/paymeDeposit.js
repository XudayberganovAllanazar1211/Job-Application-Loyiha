// Payme wallet top-up helpers used by Profile.jsx. Pure functions (no React, no DOM) so they can be tested with
// `npm test` (node --test). The backend is the only source of truth: nothing here ever marks a payment as paid.
import { t } from "./i18n/index.js"
import { formatMoney } from "./jobs/jobFormat.js"

export const DEPOSIT_ID_RE = /^[0-9a-f]{32}$/
export const OPEN_DEPOSIT_STATUSES = ["pending", "processing"]

export const isOpenDeposit = (deposit) =>
    Boolean(deposit) && OPEN_DEPOSIT_STATUSES.includes(deposit.status) && !deposit.under_review

const money = (value) => formatMoney(Number(value) || 0)

// api() returns { ...body, ok, status: <HTTP status> }, which hides the deposit's own `status`. The backend repeats it
// as `deposit_status`; restore it here. Failed responses keep `status` = HTTP code (used for 404 handling).
export function normalizeDepositResponse(result) {
    if (!result?.ok) return result
    return { ...result, httpStatus: result.httpStatus ?? result.status, status: result.deposit_status }
}

export function validateDepositAmount(raw, config) {
    const text = String(raw ?? "").trim()
    if (!/^\d+$/.test(text)) return { ok: false, error: t("payments.deposit.wholeNumber") }
    const amount = Number(text)
    const min = Number(config?.min_amount) || 1000
    const max = Number(config?.max_amount) || 50000000
    if (!Number.isSafeInteger(amount) || amount < min || amount > max) {
        return { ok: false, error: t("payments.deposit.range", { min: money(min), max: money(max) }) }
    }
    return { ok: true, amount }
}

// The backend already restricts checkout URLs to Payme; this is a second guard before leaving the site.
export function isSafeCheckoutUrl(value) {
    if (typeof value !== "string") return false
    try {
        const url = new URL(value)
        return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password
    } catch {
        return false
    }
}

// tone: info | success | warning | error  (maps to .profile-deposit-status.<tone>)
export function depositStatusMessage(tracking) {
    if (!tracking) return null
    const { status, amount, under_review: underReview, timedOut, resumed, networkError, message } = tracking
    if (status === "error") return { tone: "error", text: message || t("payments.deposit.checkFailed") }
    if (underReview && status !== "credited") {
        return { tone: "warning", text: t("payments.deposit.underReview") }
    }
    if (networkError && OPEN_DEPOSIT_STATUSES.includes(status)) {
        return { tone: "warning", text: t("payments.deposit.connectionLost") }
    }
    switch (status) {
        case "credited":
            return { tone: "success", text: t("payments.deposit.credited", { amount: money(amount) }) }
        case "pending":
        case "processing":
            if (resumed) return { tone: "info", text: t("payments.deposit.resumed", { amount: money(amount) }) }
            if (timedOut) return { tone: "warning", text: t("payments.deposit.delayed") }
            return {
                tone: "info",
                text: status === "processing"
                    ? t("payments.deposit.processing")
                    : t("payments.deposit.pending"),
            }
        case "declined":
            return { tone: "error", text: t("payments.deposit.declined") }
        case "expired":
            return { tone: "error", text: t("payments.deposit.expired") }
        case "cancelled":
            return { tone: "error", text: t("payments.deposit.cancelled") }
        case "failed":
            return { tone: "error", text: t("payments.deposit.failed") }
        case "reversed":
            return { tone: "warning", text: t("payments.deposit.reversed") }
        default:
            return { tone: "info", text: t("payments.deposit.checking") }
    }
}

// Most recent deposit the user left unfinished (e.g. closed the Payme tab), if it can still be paid.
export function pickResumableDeposit(deposits, now = Date.now()) {
    if (!Array.isArray(deposits)) return null
    return deposits.find((deposit) => {
        if (!isOpenDeposit(deposit) || !DEPOSIT_ID_RE.test(String(deposit.deposit_id || ""))) return false
        const expires = Date.parse(deposit.expires_at || "")
        return Number.isFinite(expires) && expires > now
    }) || null
}

const defaultWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Polls GET /wallet/deposits/<id> until the backend reports a final state. Returns the reason it stopped:
// "final" | "under_review" | "timeout" | "network_error" | "not_found" | "cancelled".
export async function trackDeposit({
    depositId,
    fetchStatus,
    onUpdate,
    wait = defaultWait,
    isCancelled = () => false,
    maxAttempts = 40,
    intervalMs = 3000,
    slowIntervalMs = 10000,
    maxNetworkErrors = 4,
}) {
    let attempts = 0
    let networkErrors = 0
    let last = null
    while (!isCancelled()) {
        const result = await fetchStatus(depositId)
        if (isCancelled()) return "cancelled"
        attempts += 1
        if (!result?.ok) {
            if (result?.status === 404) {
                onUpdate({ status: "error", message: result?.msg || t("payments.deposit.notFound") })
                return "not_found"
            }
            networkErrors += 1
            if (last) onUpdate({ ...last, networkError: true })
            else onUpdate({ status: "error", message: result?.msg || t("payments.deposit.checkFailed") })
            if (networkErrors >= maxNetworkErrors || attempts >= maxAttempts) return "network_error"
        } else {
            networkErrors = 0
            last = { ...result, networkError: false }
            if (result.under_review) { onUpdate(last); return "under_review" }
            if (!OPEN_DEPOSIT_STATUSES.includes(result.status)) { onUpdate(last); return "final" }
            if (attempts >= maxAttempts) { onUpdate({ ...last, timedOut: true }); return "timeout" }
            onUpdate(last)
        }
        await wait(attempts <= 20 ? intervalMs : slowIntervalMs)
    }
    return "cancelled"
}
