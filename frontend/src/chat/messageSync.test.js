import { test } from "node:test"
import assert from "node:assert/strict"
import {
    applyOlder, applyPoll, countIncoming, emptySync, mergeMessages,
    olderQuery, pollQuery, refreshReplyQuotes
} from "./messageSync.js"

const msg = (id, extra = {}) => ({ id, sender_id: 2, message: `m${id}`, change_seq: id, ...extra })
const ids = (sync) => sync.items.map((message) => message.id)
const quote = (id = 1, extra = {}) => ({
    id, sender_id: 2, message: "old", attachment_name: "", attachment_type: "", deleted: false, ...extra
})

test("initial and incremental query strings include cursors and anchors", () => {
    const start = emptySync()
    assert.equal(pollQuery(start), "limit=100&mark_read=1")
    const loaded = applyPoll(start, {
        messages: [msg(8), msg(9, { sent_at: "2026-12-01T10:00:00+00:00" })],
        changed: [], last_id: 9, cursor: 12, has_more: true
    })
    assert.equal(pollQuery(loaded), "after_id=9&since=12&mark_read=1&anchor=2026-12-01T10%3A00%3A00%2B00%3A00")
    assert.equal(pollQuery(loaded, { markRead: false }), "after_id=9&since=12&mark_read=0&anchor=2026-12-01T10%3A00%3A00%2B00%3A00")
    assert.equal(olderQuery(loaded), "before_id=8&limit=100&mark_read=0")
})

test("several new messages are appended in order without duplicates", () => {
    let sync = applyPoll(emptySync(), { messages: [msg(1)], last_id: 1, cursor: 1 })
    sync = applyPoll(sync, { messages: [msg(2), msg(3), msg(4)], changed: [], last_id: 4, cursor: 4 })
    assert.deepEqual(ids(sync), [1, 2, 3, 4])
    assert.equal(sync.lastId, 4)
})

test("overlapping and repeated responses never duplicate messages", () => {
    let sync = applyPoll(emptySync(), { messages: [msg(1), msg(2)], last_id: 2, cursor: 2 })
    const response = { messages: [msg(3), msg(4)], changed: [], last_id: 4, cursor: 4 }
    sync = applyPoll(sync, response)
    sync = applyPoll(sync, response)
    sync = applyPoll(sync, { messages: [msg(4), msg(5)], changed: [], last_id: 5, cursor: 5 })
    assert.deepEqual(ids(sync), [1, 2, 3, 4, 5])
})

test("invalid or failed responses do not change state or poison cursors", () => {
    const sync = applyPoll(emptySync(), { messages: [msg(1)], last_id: 1, cursor: 1 })
    assert.equal(applyPoll(sync, { ok: false }), sync)
    assert.equal(applyPoll(sync, undefined), sync)
    const invalid = applyPoll(sync, { messages: [], last_id: "not-a-number", cursor: "NaN" })
    assert.equal(invalid.lastId, 1)
    assert.equal(invalid.cursor, 1)
})

test("older responses cannot roll message versions or cursors backwards", () => {
    let sync = applyPoll(emptySync(), { messages: [msg(1), msg(2)], last_id: 2, cursor: 5 })
    sync = applyPoll(sync, { messages: [], changed: [msg(2, { message: "edited", change_seq: 9 })], last_id: 2, cursor: 9 })
    sync = applyPoll(sync, { messages: [], changed: [msg(2, { message: "old", change_seq: 6 })], last_id: 2, cursor: 6 })
    assert.equal(sync.items[1].message, "edited")
    assert.equal(sync.cursor, 9)
})

test("edits, deletes and read ticks update known messages only", () => {
    let sync = applyPoll(emptySync(), { messages: [msg(5), msg(6)], last_id: 6, cursor: 6, has_more: true })
    sync = applyPoll(sync, {
        messages: [],
        changed: [
            msg(5, { message: "", deleted: true, change_seq: 7 }),
            msg(6, { read_at: "2026-12-01T10:00:00+00:00", change_seq: 8 }),
            msg(2, { message: "unloaded", change_seq: 9 })
        ],
        last_id: 6, cursor: 9
    })
    assert.deepEqual(ids(sync), [5, 6])
    assert.equal(sync.items[0].deleted, true)
    assert.ok(sync.items[1].read_at)
    assert.equal(sync.hasMore, true)
})

test("older pages prepend in order and refresh quotes", () => {
    const reply = msg(6, { reply_to: quote(3) })
    let sync = applyPoll(emptySync(), { messages: [msg(5), reply], last_id: 6, cursor: 6, has_more: true })
    sync = applyOlder(sync, {
        messages: [msg(3, { message: "corrected", change_seq: 8 }), msg(4), msg(5)],
        has_more: false
    })
    assert.deepEqual(ids(sync), [3, 4, 5, 6])
    assert.equal(sync.items[3].reply_to.message, "corrected")
    assert.equal(sync.hasMore, false)
})

test("mergeMessages preserves identity when nothing changed", () => {
    const items = [msg(1), msg(2)]
    assert.equal(mergeMessages(items, []), items)
    assert.equal(mergeMessages(items, [items[0]]), items)
})

test("duplicate ids in one response retain the highest change sequence", () => {
    const sync = applyPoll(emptySync(), {
        messages: [msg(1, { message: "old", change_seq: 1 }), msg(1, { message: "new", change_seq: 2 })],
        last_id: 1, cursor: 2
    })
    assert.deepEqual(ids(sync), [1])
    assert.equal(sync.items[0].message, "new")
})

test("countIncoming counts only new messages from the other participant", () => {
    const before = [msg(1)]
    const after = [msg(1), msg(2), msg(3, { sender_id: 1 }), msg(4)]
    assert.equal(countIncoming(before, after, "1"), 2)
})

test("poll changes refresh quotes for originals outside loaded history without inserting them", () => {
    const reply = msg(50, { reply_to: quote(3) })
    let sync = applyPoll(emptySync(), { messages: [reply], last_id: 50, cursor: 50, has_more: true })
    sync = applyPoll(sync, { messages: [], changed: [msg(3, { deleted: true, message: "", change_seq: 60 })], last_id: 50, cursor: 60 })
    assert.equal(sync.items.length, 1)
    assert.equal(sync.items[0].reply_to.deleted, true)
    assert.equal(sync.items[0].reply_to.message, "")
})

test("reply quote comparison includes sender and all attachment fields", () => {
    const original = msg(1, { attachment_type: "pdf", attachment_name: "file.pdf" })
    const items = [msg(2, { reply_to: quote(1, { attachment_type: "image", attachment_name: "old.png" }) })]
    const next = refreshReplyQuotes(items, [original])
    assert.equal(next[0].reply_to.attachment_type, "pdf")
    assert.equal(next[0].reply_to.attachment_name, "file.pdf")
})

test("empty initial response is a loaded empty chat", () => {
    const sync = applyPoll(emptySync(), { messages: [], changed: [], last_id: 0, cursor: 0, has_more: false })
    assert.equal(sync.loaded, true)
    assert.equal(sync.lastId, 0)
    assert.equal(sync.hasMore, false)
})

test("resync replaces stale history after a database restore", () => {
    let sync = applyPoll(emptySync(), { messages: [msg(100)], last_id: 100, cursor: 100 })
    sync = applyPoll(sync, { messages: [msg(4)], changed: [], last_id: 4, cursor: 4, resync: true, has_more: false })
    assert.deepEqual(ids(sync), [4])
    assert.equal(sync.lastId, 4)
    assert.equal(sync.cursor, 4)
})

test("older-page quote refresh never overwrites a newer loaded original", () => {
    const reply = msg(5, { reply_to: quote(1, { message: "latest" }) })
    let sync = applyPoll(emptySync(), {
        messages: [msg(1, { message: "latest", change_seq: 10 }), reply],
        last_id: 5, cursor: 10, has_more: true
    })
    sync = applyOlder(sync, {
        messages: [msg(1, { message: "stale", change_seq: 4 }), msg(2), msg(3)],
        has_more: false
    })
    assert.equal(sync.items.find((item) => item.id === 5).reply_to.message, "latest")
})
