// Pure helpers for incremental chat sync (GET /messages/<job>?after_id=&since=).
// State: { items (oldest first, unique ids), lastId, cursor, hasMore, loaded }.

export const INITIAL_PAGE_SIZE = 100
export const OLDER_PAGE_SIZE = 100
export const SEARCH_HISTORY_LIMIT = 500
export const MAX_PAGE_SIZE = 200

export const emptySync = () => ({ items: [], lastId: 0, cursor: 0, hasMore: false, loaded: false })

const numberOr = (value, fallback = 0) => {
    const number = Number(value)
    return Number.isSafeInteger(number) && number >= 0 ? number : fallback
}

const seqOf = (message) => numberOr(message?.change_seq)

// Merge by id, preserving the latest server version. onlyKnown updates existing ids only.
export function mergeMessages(items, incoming, { onlyKnown = false } = {}) {
    if (!incoming?.length) return items
    const byId = new Map(items.map((message) => [message.id, message]))
    let changed = false
    for (const message of incoming) {
        if (message?.id == null) continue
        const current = byId.get(message.id)
        if (!current) {
            if (onlyKnown) continue
            byId.set(message.id, message)
            changed = true
        } else if (seqOf(message) > seqOf(current)) {
            byId.set(message.id, message)
            changed = true
        }
    }
    if (!changed) return items
    return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id))
}

export function pollQuery(sync, { markRead = true } = {}) {
    const mark = markRead ? "1" : "0"
    if (!sync.loaded) return `limit=${INITIAL_PAGE_SIZE}&mark_read=${mark}`
    const newest = sync.items[sync.items.length - 1]
    const anchor = newest && newest.id === sync.lastId && newest.sent_at
        ? `&anchor=${encodeURIComponent(newest.sent_at)}`
        : ""
    return `after_id=${numberOr(sync.lastId)}&since=${numberOr(sync.cursor)}&mark_read=${mark}${anchor}`
}

export function olderQuery(sync, size = OLDER_PAGE_SIZE) {
    const oldest = sync.items[0]?.id
    const limit = Math.max(1, Math.min(MAX_PAGE_SIZE, numberOr(size, OLDER_PAGE_SIZE)))
    return oldest
        ? `before_id=${encodeURIComponent(oldest)}&limit=${limit}&mark_read=0`
        : `limit=${limit}&mark_read=0`
}

function replyPreview(original) {
    const deleted = Boolean(original.deleted)
    return {
        id: original.id,
        sender_id: original.sender_id,
        message: deleted ? "" : String(original.message || "").slice(0, 200),
        attachment_name: deleted ? "" : original.attachment_name || "",
        attachment_type: deleted ? "" : original.attachment_type || "",
        deleted
    }
}

export function refreshReplyQuotes(items, updated) {
    if (!updated?.length) return items
    const byId = new Map()
    for (const message of updated) {
        if (message?.id == null) continue
        const current = byId.get(message.id)
        if (!current || seqOf(message) > seqOf(current)) byId.set(message.id, message)
    }
    let changed = false
    const next = items.map((message) => {
        const current = message.reply_to
        const original = current && byId.get(current.id)
        if (!original) return message
        const quote = replyPreview(original)
        const same = current.id === quote.id
            && current.sender_id === quote.sender_id
            && current.message === quote.message
            && current.attachment_name === quote.attachment_name
            && current.attachment_type === quote.attachment_type
            && current.deleted === quote.deleted
        if (same) return message
        changed = true
        return { ...message, reply_to: quote }
    })
    return changed ? next : items
}

export function applyPoll(sync, response) {
    if (!response || !Array.isArray(response.messages)) return sync
    // A changed anchor means the server history was restored/replaced; old ids are no longer safe.
    const base = response.resync ? emptySync() : sync
    let items = mergeMessages(base.items, response.messages)
    items = mergeMessages(items, response.changed || [], { onlyKnown: true })
    items = refreshReplyQuotes(items, [...response.messages, ...(response.changed || [])])
    const lastId = Math.max(
        numberOr(base.lastId),
        numberOr(response.last_id),
        items.length ? numberOr(items[items.length - 1].id) : 0
    )
    return {
        items,
        lastId,
        cursor: Math.max(numberOr(base.cursor), numberOr(response.cursor)),
        hasMore: base.loaded ? base.hasMore : Boolean(response.has_more),
        loaded: true
    }
}

export function applyOlder(sync, response) {
    if (!response || !Array.isArray(response.messages)) return sync
    const items = mergeMessages(sync.items, response.messages)
    return {
        ...sync,
        items: refreshReplyQuotes(items, response.messages),
        hasMore: Boolean(response.has_more)
    }
}

export function countIncoming(before, after, myId) {
    const known = new Set(before.map((message) => message.id))
    const previousLast = before.length ? Number(before[before.length - 1].id) : 0
    return after.filter((message) =>
        !known.has(message.id)
        && Number(message.id) > previousLast
        && String(message.sender_id) !== String(myId)
    ).length
}
