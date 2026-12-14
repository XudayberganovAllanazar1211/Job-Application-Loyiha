// Checks for a withdrawal request before it is sent. The server repeats every check;
// these only give a faster, clearer answer in the form.

export const WITHDRAWAL_NOTE_MAX = 300
export const WITHDRAWAL_MAX_PENDING = 3

const STATUS_KEYS = {
    pending: "profile.withdrawals.status.pending",
    paid: "profile.withdrawals.status.paid",
    rejected: "profile.withdrawals.status.rejected",
    cancelled: "profile.withdrawals.status.cancelled"
}

// 13-19 digits in a row (spaces or dashes allowed) look like a full card number.
// FinJob never stores card numbers, so such a note is refused before it is sent.
export function looksLikeCardNumber(text) {
    return /(?:\d[ -]?){13,19}/.test(String(text || ""))
}

export function withdrawalStatusKey(status) {
    return STATUS_KEYS[status] || STATUS_KEYS.pending
}

// Returns a translation key for the first problem, or "" when the request can be sent.
export function validateWithdrawal({ amount, balance, note = "", pendingCount = 0 }) {
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) return "profile.wallet.invalidAmount"
    if (value > Number(balance || 0)) return "profile.wallet.notEnough"
    if (String(note).length > WITHDRAWAL_NOTE_MAX) return "profile.withdrawals.noteTooLong"
    if (looksLikeCardNumber(note)) return "profile.withdrawals.noCardNumbers"
    if (pendingCount >= WITHDRAWAL_MAX_PENDING) return "profile.withdrawals.tooManyPending"
    return ""
}
