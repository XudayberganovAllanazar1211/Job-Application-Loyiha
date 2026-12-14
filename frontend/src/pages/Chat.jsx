import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"
import AppLayout from "../components/AppLayout"
import Icon from "../components/Icon"
import { api } from "../api"
import { ImageViewer } from "../components/JobImages"
import { useNow } from "../useNow"
import ConversationList, { Avatar } from "../chat/ConversationList"
import { useConversations } from "../chat/useConversations"
import { usePoller } from "../chat/usePoller"
import {
    applyOlder, applyPoll, countIncoming, emptySync, olderQuery, pollQuery, SEARCH_HISTORY_LIMIT
} from "../chat/messageSync"
import {
    formatLastSeen,
    formatMessageDate,
    formatMessageTime,
    isGroupedWith,
    jobStatusLabel,
    messageDateKey,
    messagePreview,
    splitLinks
} from "../chat/chatUtils"
import { formatMoney } from "../jobs/jobFormat"
import { t } from "../i18n/index.js"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")
const MAX_FILE_SIZE = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp", "gif", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "zip"]
const EMOJIS = ["😀", "😂", "😊", "😍", "🤝", "👍", "👌", "🙏", "👏", "🔥", "✅", "❌", "⏰", "💰", "📍", "📎", "🛠️", "🚚", "🏠", "📦", "❤️", "🎉", "🤔", "😅"]
const QUICK_REPLY_KEYS = ["chat.quickReply.greeting", "chat.quickReply.startWhen", "chat.quickReply.askLocation", "chat.quickReply.agreed"]
// `value` is what /report stores and admins read, so it stays the same in every language.
const OTHER_REASON = "Boshqa sabab"
const REPORT_REASONS = [
    { value: "Spam", labelKey: "chat.report.reason.spam" },
    { value: "Haqorat / tahqirlash", labelKey: "chat.report.reason.insult" },
    { value: "Firibgarlik", labelKey: "chat.report.reason.fraud" },
    { value: "Nomaqbul kontent", labelKey: "chat.report.reason.inappropriate" },
    { value: "Tahdid", labelKey: "chat.report.reason.threat" },
    { value: "Reklama", labelKey: "chat.report.reason.ads" },
    { value: "Shaxsiy ma’lumot tarqatish", labelKey: "chat.report.reason.privacy" },
    { value: OTHER_REASON, labelKey: "chat.report.reason.other" }
]

function fileExtension(name) {
    const parts = String(name || "").toLowerCase().split(".")
    return parts.length > 1 ? parts.pop() : ""
}

function formatSize(bytes) {
    if (!Number.isFinite(bytes)) return ""
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Renders text with clickable links and (optionally) highlighted search matches.
function MessageText({ text, highlight }) {
    const query = highlight.trim().toLowerCase()
    return splitLinks(text).map((part, index) => {
        if (part.type === "link") {
            return <a key={index} href={part.value} target="_blank" rel="noopener noreferrer nofollow">{part.value}</a>
        }
        if (!query) return <span key={index}>{part.value}</span>
        const pieces = []
        const lower = part.value.toLowerCase()
        let from = 0
        let at = lower.indexOf(query)
        while (at !== -1) {
            if (at > from) pieces.push(part.value.slice(from, at))
            pieces.push(<mark key={`${index}-${at}`}>{part.value.slice(at, at + query.length)}</mark>)
            from = at + query.length
            at = lower.indexOf(query, from)
        }
        pieces.push(part.value.slice(from))
        return <span key={index}>{pieces}</span>
    })
}

export default function Chat() {
    const { jobId } = useParams()
    const activeJobIdRef = useRef(jobId)
    const location = useLocation()
    const navigate = useNavigate()
    const token = localStorage.getItem("token") || ""
    const me = JSON.parse(localStorage.getItem("user") || "null")
    const myId = String(me?.id ?? "")
    const now = useNow(30000)
    const conversations = useConversations(token)
    const refreshConversations = conversations.refresh

    // The job comes from the previous page (instant) and is then refreshed from the server.
    const [jobState, setJobState] = useState({ jobId, data: location.state?.job || null })
    if (jobState.jobId !== jobId) {
        setJobState({ jobId, data: location.state?.job || null })
    }
    const job = jobState.data

    const syncRef = useRef(emptySync())
    const [messageState, setMessageState] = useState({ jobId, ...emptySync() })
    if (messageState.jobId !== jobId) {
        setMessageState({ jobId, ...emptySync() })
    }
    const messages = messageState.items

    const [text, setText] = useState("")
    const [pendingFile, setPendingFile] = useState(null)
    const [replyTo, setReplyTo] = useState(null)
    const [editing, setEditing] = useState(null)
    const [sending, setSending] = useState(false)
    const [notice, setNotice] = useState(null)
    const [otherOnline, setOtherOnline] = useState(false)
    const [otherLastSeen, setOtherLastSeen] = useState("")
    const [otherTyping, setOtherTyping] = useState(false)
    const [otherAvatarUrl, setOtherAvatarUrl] = useState("")
    const [searchOpen, setSearchOpen] = useState(false)
    const [searchQuery, setSearchQuery] = useState("")
    const [searchIndex, setSearchIndex] = useState(0)
    const [menuFor, setMenuFor] = useState(null)
    const [flashId, setFlashId] = useState(null)
    const [newCount, setNewCount] = useState(0)
    const [atBottom, setAtBottom] = useState(true)
    const [dragOver, setDragOver] = useState(false)
    const [emojiOpen, setEmojiOpen] = useState(false)
    const [reportTarget, setReportTarget] = useState(null)
    const [reportReason, setReportReason] = useState(REPORT_REASONS[0].value)
    const [reportDetails, setReportDetails] = useState("")
    const [reportSending, setReportSending] = useState(false)
    const [deleteTarget, setDeleteTarget] = useState(null)

    const fileInputRef = useRef(null)
    const textareaRef = useRef(null)
    const listRef = useRef(null)
    const stickToBottomRef = useRef(true)
    const typingTimerRef = useRef(null)
    const typingSentRef = useRef(false)
    const olderLoadingRef = useRef(false)
    const searchLoadingRef = useRef(false)

    // The other participant: if I created the job it is the worker, otherwise the creator.
    const iAmOwner = Boolean(job) && String(job.user_id) === myId
    const otherIdRaw = job ? String(iAmOwner ? job.worker_id ?? "" : job.user_id ?? "") : ""
    const receiverId = otherIdRaw && otherIdRaw !== "null" && otherIdRaw !== "undefined" ? otherIdRaw : ""
    const conversation = conversations.items.find((item) => String(item.job_id) === String(jobId))
    const otherName = (job && (iAmOwner
        ? [job.worker_first, job.worker_last].filter(Boolean).join(" ") || job.worker_username
        : [job.creator_first, job.creator_last].filter(Boolean).join(" ") || job.creator_username))
        || conversation?.other_name || conversation?.other_username || t("chat.user.fallback")
    const otherUsername = (job && (iAmOwner ? job.worker_username : job.creator_username)) || conversation?.other_username || ""
    const avatarUrl = otherAvatarUrl || conversation?.other_avatar_url || ""

    const showNotice = useCallback((message, tone = "warn") => setNotice({ message, tone, at: Date.now() }), [])

    useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 4500)
        return () => clearTimeout(timer)
    }, [notice])

    const loadMessages = useCallback(async () => {
        if (document.hidden) return false
        const before = syncRef.current
        const result = await api(`/messages/${jobId}?${pollQuery(before)}`, { token })
        if (activeJobIdRef.current !== jobId) return false
        if (result?.ok === false && Number(result.status) === 403) {
            navigate("/conversations", {
                replace: true,
                state: { noticeKey: "chat.notice.noAccess" }
            })
            return false
        }
        if (!Array.isArray(result?.messages)) return false
        const next = applyPoll(before, result)
        const added = countIncoming(before.items, next.items, myId)
        if (!result.resync && added && !stickToBottomRef.current) setNewCount((count) => count + added)
        syncRef.current = next
        setMessageState({ jobId, ...next })
        const theirs = next.items.find((message) => String(message.sender_id) !== myId && message.sender_avatar_url)
        if (theirs) setOtherAvatarUrl(theirs.sender_avatar_url)
        return true
    }, [jobId, token, myId, navigate])

    const loadOlder = useCallback(async (size) => {
        const before = syncRef.current
        if (!before.loaded || !before.hasMore || olderLoadingRef.current) return
        olderLoadingRef.current = true
        const element = listRef.current
        const previousHeight = element?.scrollHeight || 0
        try {
            const result = await api(`/messages/${jobId}?${olderQuery(before, size)}`, { token })
            if (activeJobIdRef.current !== jobId || !Array.isArray(result?.messages)) return
            const next = applyOlder(syncRef.current, result)
            syncRef.current = next
            setMessageState({ jobId, ...next })
            requestAnimationFrame(() => {
                if (element) element.scrollTop += element.scrollHeight - previousHeight
            })
        } finally {
            olderLoadingRef.current = false
        }
    }, [jobId, token])

    const loadSearchHistory = useCallback(async () => {
        if (searchLoadingRef.current || olderLoadingRef.current) return
        searchLoadingRef.current = true
        olderLoadingRef.current = true
        try {
            while (syncRef.current.items.length < SEARCH_HISTORY_LIMIT && syncRef.current.hasMore) {
                const before = syncRef.current
                const remaining = SEARCH_HISTORY_LIMIT - before.items.length
                const size = Math.min(100, remaining)
                const element = listRef.current
                const previousHeight = element?.scrollHeight || 0
                const result = await api(`/messages/${jobId}?${olderQuery(before, size)}`, { token })
                if (activeJobIdRef.current !== jobId) break
                if (!Array.isArray(result?.messages) || !result.messages.length) {
                    if (result && Array.isArray(result.messages)) {
                        const next = applyOlder(before, result)
                        syncRef.current = next
                        setMessageState({ jobId, ...next })
                    }
                    break
                }
                const next = applyOlder(before, result)
                syncRef.current = next
                setMessageState({ jobId, ...next })
                requestAnimationFrame(() => {
                    if (element) element.scrollTop += element.scrollHeight - previousHeight
                })
                if (next.items.length === before.items.length && next.hasMore === before.hasMore) break
            }
        } finally {
            searchLoadingRef.current = false
            olderLoadingRef.current = false
        }
    }, [jobId, token])

    const loadPresence = useCallback(async () => {
        if (!receiverId || document.hidden) return
        const result = await api(`/presence/${receiverId}?job_id=${encodeURIComponent(jobId)}`, { token })
        if (result?.ok) {
            setOtherOnline(Boolean(result.online))
            setOtherLastSeen(result.last_seen_at || "")
        }
    }, [receiverId, jobId, token])

    const loadTyping = useCallback(async () => {
        if (document.hidden) return
        const result = await api(`/typing/${jobId}`, { token })
        if (result?.ok) setOtherTyping(Boolean(result.typing))
    }, [jobId, token])

    const sendTypingState = useCallback((active) => {
        if (typingSentRef.current === active) return
        typingSentRef.current = active
        api(`/typing/${jobId}`, { method: "POST", body: { typing: active }, token })
    }, [jobId, token])

    // Fresh job data for this chat.
    useEffect(() => {
        let cancelled = false
        const loadJob = async () => {
            const jobData = await api(`/jobs/${jobId}`, { token })
            if (cancelled) return
            if (jobData?.ok === false && Number(jobData.status) === 404) {
                navigate("/conversations", { replace: true, state: { noticeKey: "chat.notice.notFound" } })
                return
            }
            if (jobData?.id) setJobState({ jobId, data: jobData })
        }
        loadJob()
        return () => {
            cancelled = true
        }
    }, [jobId, token, navigate])

    // The other participant's avatar from their public profile.
    useEffect(() => {
        if (!otherUsername) return undefined
        let cancelled = false
        const loadOtherProfile = async () => {
            const profile = await api(`/profiles/${encodeURIComponent(otherUsername)}`, { token })
            if (!cancelled && profile?.id && profile.username === otherUsername && profile.avatar_url) {
                setOtherAvatarUrl(profile.avatar_url)
            }
        }
        loadOtherProfile()
        return () => {
            cancelled = true
        }
    }, [otherUsername, token])

    // Reset per-chat state when switching chats.
    useLayoutEffect(() => {
        activeJobIdRef.current = jobId
        syncRef.current = emptySync()
        stickToBottomRef.current = true
        typingSentRef.current = false
        olderLoadingRef.current = false
        searchLoadingRef.current = false
    }, [jobId])

    // Message sync uses one managed, non-overlapping poller; presence and typing remain lightweight.
    const refreshMessages = usePoller(loadMessages, 3000, { enabled: Boolean(jobId), pauseWhenHidden: true })

    useEffect(() => {
        const startPresence = async () => {
            api("/presence", { method: "POST", token })
            await loadPresence()
        }
        startPresence()
        const presenceInterval = setInterval(loadPresence, 10000)
        const typingInterval = setInterval(loadTyping, 2000)
        const heartbeat = setInterval(() => api("/presence", { method: "POST", token }), 30000)
        const handleVisibility = () => {
            if (!document.hidden) {
                refreshMessages()
                loadPresence()
                loadTyping()
            }
        }
        document.addEventListener("visibilitychange", handleVisibility)
        return () => {
            clearInterval(presenceInterval)
            clearInterval(typingInterval)
            clearInterval(heartbeat)
            clearTimeout(typingTimerRef.current)
            sendTypingState(false)
            document.removeEventListener("visibilitychange", handleVisibility)
        }
    }, [refreshMessages, loadPresence, loadTyping, sendTypingState, token])

    const scrollToBottom = useCallback((behavior = "smooth") => {
        const list = listRef.current
        if (list) list.scrollTo({ top: list.scrollHeight, behavior })
    }, [])

    // Keep the view pinned to the newest message unless the user scrolled up to read.
    // The first render of a chat jumps straight to the bottom; later updates scroll smoothly.
    const initialScrollRef = useRef("")
    useEffect(() => {
        if (!messageState.loaded) return
        if (initialScrollRef.current !== jobId) {
            initialScrollRef.current = jobId
            stickToBottomRef.current = true
            scrollToBottom("auto")
            return
        }
        if (stickToBottomRef.current) scrollToBottom("smooth")
    }, [messages, messageState.loaded, otherTyping, jobId, scrollToBottom])

    // Images change the height after they load; stay at the bottom if we were there.
    const handleMediaLoad = useCallback(() => {
        if (stickToBottomRef.current) scrollToBottom("auto")
    }, [scrollToBottom])

    const handleScroll = (event) => {
        const element = event.currentTarget
        const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight <= 90
        stickToBottomRef.current = nearBottom
        if (nearBottom !== atBottom) setAtBottom(nearBottom)
        if (nearBottom && newCount) setNewCount(0)
        if (element.scrollTop <= 60) loadOlder()
    }

    const jumpToBottom = () => {
        stickToBottomRef.current = true
        setNewCount(0)
        scrollToBottom()
    }

    const jumpToMessage = (id) => {
        const element = document.getElementById(`msg-${id}`)
        if (!element) {
            showNotice(t("chat.notice.originalNotFound"))
            return
        }
        stickToBottomRef.current = false
        element.scrollIntoView({ behavior: "smooth", block: "center" })
        setFlashId(id)
        setTimeout(() => setFlashId((current) => (current === id ? null : current)), 1600)
    }

    // ----- search -----
    const query = searchOpen ? searchQuery.trim().toLowerCase() : ""
    const matchIds = query
        ? messages.filter((message) => !message.deleted && message.message.toLowerCase().includes(query)).map((message) => message.id)
        : []
    // Index 0 is the newest match; higher indexes go back in time.
    const matchPosition = matchIds.length ? Math.min(searchIndex, matchIds.length - 1) : 0
    const activeMatch = matchIds.length ? matchIds[matchIds.length - 1 - matchPosition] : null

    useEffect(() => {
        if (activeMatch == null) return
        stickToBottomRef.current = false
        document.getElementById(`msg-${activeMatch}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, [activeMatch])

    const stepSearch = (direction) => {
        if (!matchIds.length) return
        // +1 = older match (up), -1 = newer match (down); wraps around.
        setSearchIndex((index) => (Math.min(index, matchIds.length - 1) + direction + matchIds.length) % matchIds.length)
    }

    const closeSearch = () => {
        setSearchOpen(false)
        setSearchQuery("")
        setSearchIndex(0)
    }

    useEffect(() => {
        if (searchOpen) loadSearchHistory()
    }, [searchOpen, loadSearchHistory])

    // ----- composer -----
    const resizeTextarea = () => {
        const element = textareaRef.current
        if (!element) return
        element.style.height = "auto"
        element.style.height = `${Math.min(element.scrollHeight, 160)}px`
    }

    const clearPendingFile = useCallback(() => {
        setPendingFile((current) => {
            if (current?.url) URL.revokeObjectURL(current.url)
            return null
        })
        if (fileInputRef.current) fileInputRef.current.value = ""
    }, [])

    const attachFile = (file) => {
        if (!file) return
        if (editing) {
            showNotice(t("chat.notice.noFileWhileEditing"))
            return
        }
        const extension = fileExtension(file.name) || (file.type === "image/png" ? "png" : "")
        if (!ALLOWED_EXTENSIONS.includes(extension)) {
            showNotice(t("chat.notice.fileTypeNotAllowed"))
            return
        }
        if (file.size > MAX_FILE_SIZE) {
            showNotice(t("chat.notice.fileTooBig"))
            return
        }
        // Pasted screenshots often have no name; give them one with the right extension.
        const named = file.name ? file : new File([file], `rasm.${extension}`, { type: file.type })
        const isImage = ["png", "jpg", "jpeg", "webp", "gif"].includes(extension)
        setPendingFile((current) => {
            if (current?.url) URL.revokeObjectURL(current.url)
            return { file: named, url: isImage ? URL.createObjectURL(named) : "", isImage }
        })
        textareaRef.current?.focus()
    }

    useEffect(() => () => {
        // Free the preview URL when leaving the page.
        setPendingFile((current) => {
            if (current?.url) URL.revokeObjectURL(current.url)
            return current
        })
    }, [])

    const handleTextChange = (event) => {
        const value = event.target.value
        setText(value)
        resizeTextarea()
        if (editing) return
        clearTimeout(typingTimerRef.current)
        sendTypingState(Boolean(value.trim()))
        if (value.trim()) typingTimerRef.current = setTimeout(() => sendTypingState(false), 2500)
    }

    const insertEmoji = (emoji) => {
        const element = textareaRef.current
        const start = element?.selectionStart ?? text.length
        const end = element?.selectionEnd ?? text.length
        const next = text.slice(0, start) + emoji + text.slice(end)
        setText(next)
        setEmojiOpen(false)
        requestAnimationFrame(() => {
            element?.focus()
            element?.setSelectionRange(start + emoji.length, start + emoji.length)
            resizeTextarea()
        })
    }

    const startReply = (message) => {
        setEditing(null)
        setReplyTo(message)
        setMenuFor(null)
        textareaRef.current?.focus()
    }

    const startEdit = (message) => {
        clearPendingFile()
        setReplyTo(null)
        setEditing(message)
        setText(message.message)
        setMenuFor(null)
        requestAnimationFrame(() => {
            textareaRef.current?.focus()
            resizeTextarea()
        })
    }

    const cancelComposerMode = () => {
        if (editing) setText("")
        setEditing(null)
        setReplyTo(null)
        requestAnimationFrame(resizeTextarea)
    }

    const copyMessage = async (message) => {
        setMenuFor(null)
        try {
            await navigator.clipboard.writeText(message.message)
            showNotice(t("chat.notice.copied"), "ok")
        } catch {
            showNotice(t("chat.notice.copyFailed"))
        }
    }

    const send = async (event) => {
        event?.preventDefault()
        if (sending) return
        const value = text.trim()

        if (editing) {
            if (!value && !editing.attachment_url) return
            if (value === editing.message.trim()) {
                cancelComposerMode()
                return
            }
            setSending(true)
            const result = await api(`/message/${editing.id}`, { method: "PATCH", body: { message: value }, token })
            setSending(false)
            if (!result?.ok) {
                showNotice(result?.msg || t("chat.notice.editFailed"))
                return
            }
            setEditing(null)
            setText("")
            requestAnimationFrame(resizeTextarea)
            await refreshMessages()
            refreshConversations()
            return
        }

        if (!value && !pendingFile) return
        const body = new FormData()
        body.append("receiver_id", String(Number(receiverId) || ""))
        body.append("job_id", String(Number(jobId)))
        body.append("message", value)
        if (replyTo) body.append("reply_to_id", String(replyTo.id))
        if (pendingFile) body.append("file", pendingFile.file)

        setSending(true)
        clearTimeout(typingTimerRef.current)
        sendTypingState(false)
        const result = await api("/message", { method: "POST", body, token })
        setSending(false)

        if (result?.ok) {
            setText("")
            setReplyTo(null)
            clearPendingFile()
            stickToBottomRef.current = true
            requestAnimationFrame(resizeTextarea)
            await refreshMessages()
            refreshConversations()
            textareaRef.current?.focus()
        } else {
            showNotice(result?.msg || t("chat.notice.sendFailed"))
        }
    }

    const handleComposerKeyDown = (event) => {
        if (event.key === "Escape") {
            if (emojiOpen) setEmojiOpen(false)
            else if (replyTo || editing) cancelComposerMode()
            return
        }
        // Arrow up in an empty box edits your last message (like popular messengers).
        if (event.key === "ArrowUp" && !text && !pendingFile && !editing) {
            const lastOwn = [...messages].reverse().find((message) => String(message.sender_id) === myId && !message.deleted && message.message)
            if (lastOwn) {
                event.preventDefault()
                startEdit(lastOwn)
            }
            return
        }
        const coarsePointer = window.matchMedia?.("(pointer: coarse)").matches
        if (event.key === "Enter" && !event.shiftKey && !coarsePointer && !event.nativeEvent.isComposing) {
            event.preventDefault()
            send()
        }
    }

    const handlePaste = (event) => {
        const file = [...(event.clipboardData?.files || [])][0]
        if (file) {
            event.preventDefault()
            attachFile(file)
        }
    }

    const handleDrop = (event) => {
        event.preventDefault()
        setDragOver(false)
        attachFile(event.dataTransfer?.files?.[0])
    }

    // ----- delete / report / attachments -----
    const confirmDelete = async () => {
        const target = deleteTarget
        setDeleteTarget(null)
        if (!target) return
        const result = await api(`/message/${target.id}`, { method: "DELETE", token })
        if (!result?.ok) {
            showNotice(result?.msg || t("chat.notice.deleteFailed"))
            return
        }
        if (editing?.id === target.id) cancelComposerMode()
        if (replyTo?.id === target.id) setReplyTo(null)
        await refreshMessages()
        refreshConversations()
    }

    const openReport = (message) => {
        setMenuFor(null)
        setReportReason(REPORT_REASONS[0].value)
        setReportDetails("")
        setReportTarget(message)
    }

    const submitReport = async (event) => {
        event.preventDefault()
        if (!reportTarget) return
        if (reportReason === OTHER_REASON && !reportDetails.trim()) {
            showNotice(t("chat.report.needDetails"))
            return
        }
        setReportSending(true)
        const result = await api("/report", {
            method: "POST",
            body: {
                job_id: Number(jobId),
                message_id: Number(reportTarget.id),
                reported_user_id: Number(reportTarget.sender_id),
                reason: reportReason === OTHER_REASON ? reportDetails.trim().slice(0, 120) : reportReason,
                details: reportDetails.trim()
            },
            token
        })
        setReportSending(false)
        setReportTarget(null)
        showNotice(result?.msg || t("chat.report.sent"), result?.ok ? "ok" : "warn")
    }

    const openAttachment = async (url) => {
        try {
            const response = await fetch(API_BASE + url, { headers: { Authorization: `Bearer ${token}` } })
            if (!response.ok) throw new Error(`Attachment request failed: ${response.status}`)
            const blob = await response.blob()
            const objectUrl = URL.createObjectURL(blob)
            window.open(objectUrl, "_blank", "noopener,noreferrer")
            setTimeout(() => URL.revokeObjectURL(objectUrl), 60000)
        } catch {
            showNotice(t("chat.notice.fileOpenFailed"))
        }
    }

    // ----- render -----
    const statusLine = otherTyping
        ? <span className="msgr-typing-text">{t("chat.presence.typing")}<span className="msgr-dots"><i /><i /><i /></span></span>
        : otherOnline ? <span className="msgr-status-online">{t("chat.presence.online")}</span>
            : otherLastSeen ? t("chat.presence.lastSeen", { time: formatLastSeen(otherLastSeen, now) }) : t("chat.presence.offline")
    const jobStatus = jobStatusLabel(job?.status)
    const jobLabel = job?.title || t("chat.jobNumber", { id: jobId })
    const canSend = Boolean(text.trim() || pendingFile) && !sending

    return (
        <AppLayout title={t("chat.title")} subtitle={jobLabel} fullBleed>
            <div className="messenger messenger-thread-open">
                <ConversationList
                    items={conversations.items}
                    loading={conversations.loading}
                    error={conversations.error}
                    activeJobId={jobId}
                    myId={myId}
                />

                <section
                    className={`msgr-thread ${dragOver ? "drag-over" : ""}`}
                    aria-label={t("chat.thread.label", { name: otherName })}
                    onDragOver={(event) => {
                        if ([...(event.dataTransfer?.types || [])].includes("Files")) {
                            event.preventDefault()
                            if (!dragOver) setDragOver(true)
                        }
                    }}
                    onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false)
                    }}
                    onDrop={handleDrop}
                >
                    <header className="msgr-header">
                        <button type="button" className="msgr-icon-btn msgr-back" onClick={() => navigate("/conversations")} aria-label={t("chat.header.back")}><Icon name="arrowLeft" size={18} /></button>
                        <button
                            type="button"
                            className="msgr-peer"
                            onClick={() => otherUsername && navigate(`/profile/${otherUsername}`)}
                            disabled={!otherUsername}
                            title={otherUsername ? t("chat.header.viewProfile") : undefined}
                        >
                            <Avatar url={avatarUrl} name={otherName} online={otherOnline} />
                            <span className="msgr-peer-text">
                                <strong>{otherName}</strong>
                                <small>{statusLine}</small>
                            </span>
                        </button>
                        <div className="msgr-header-actions">
                            <button
                                type="button"
                                className={`msgr-icon-btn ${searchOpen ? "active" : ""}`}
                                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
                                aria-label={t("chat.search.open")}
                                title={t("chat.search.title")}
                            >
                                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                            </button>
                            <Link className="msgr-job-link" to={`/jobs?job=${jobId}`}>{t("chat.header.viewJob")}</Link>
                        </div>
                    </header>

                    <div className="msgr-jobbar">
                        <span className="msgr-jobbar-title" title={job?.title || ""}><Icon name="briefcase" size={15} />{jobLabel}</span>
                        {job?.price != null && (
                            <span className="msgr-jobbar-price">{formatMoney(job.price, job.currency || "UZS")}</span>
                        )}
                        {jobStatus && <span className={`msgr-jobbar-status status-${job.status}`}>{jobStatus}</span>}
                    </div>

                    {searchOpen && (
                        <div className="msgr-searchbar">
                            <input
                                autoFocus
                                type="search"
                                placeholder={t("chat.search.placeholder")}
                                value={searchQuery}
                                onChange={(event) => {
                                    setSearchQuery(event.target.value)
                                    setSearchIndex(0)
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter") stepSearch(event.shiftKey ? -1 : 1)
                                    if (event.key === "Escape") closeSearch()
                                }}
                            />
                            <span className="msgr-search-count">
                                {query ? (matchIds.length ? `${matchPosition + 1} / ${matchIds.length}` : t("chat.search.noMatches")) : ""}
                            </span>
                            <button type="button" className="msgr-icon-btn" onClick={() => stepSearch(1)} disabled={!matchIds.length} aria-label={t("chat.search.older")}><Icon name="chevronUp" size={17} /></button>
                            <button type="button" className="msgr-icon-btn" onClick={() => stepSearch(-1)} disabled={!matchIds.length} aria-label={t("chat.search.newer")}><Icon name="chevronDown" size={17} /></button>
                            <button type="button" className="msgr-icon-btn" onClick={closeSearch} aria-label={t("chat.search.close")}><Icon name="x" size={17} /></button>
                        </div>
                    )}

                    <div className="msgr-messages" ref={listRef} onScroll={handleScroll} onClick={() => menuFor && setMenuFor(null)}>
                        {!messageState.loaded && (
                            <div className="msgr-loading">
                                <span className="skeleton msgr-skel left" />
                                <span className="skeleton msgr-skel right" />
                                <span className="skeleton msgr-skel left short" />
                            </div>
                        )}

                        {messageState.loaded && !messages.length && (
                            <div className="msgr-empty">
                                <span className="msgr-placeholder-icon" aria-hidden="true"><Icon name="chat" size={24} /></span>
                                <h3>{t("chat.empty.title")}</h3>
                                <p>{t("chat.empty.text", { name: otherName })}</p>
                                <div className="msgr-quick">
                                    {QUICK_REPLY_KEYS.map((replyKey) => {
                                        const reply = t(replyKey)
                                        return <button type="button" key={replyKey} onClick={() => { setText(reply); requestAnimationFrame(() => { textareaRef.current?.focus(); resizeTextarea() }) }}>{reply}</button>
                                    })}
                                </div>
                            </div>
                        )}

                        {messages.map((message, index) => {
                            const previous = messages[index - 1]
                            const next = messages[index + 1]
                            const mine = String(message.sender_id) === myId
                            const showDate = messageDateKey(message.sent_at) !== messageDateKey(previous?.sent_at)
                            const groupedWithPrevious = !showDate && isGroupedWith(previous, message)
                            const groupedWithNext = isGroupedWith(message, next) && messageDateKey(next?.sent_at) === messageDateKey(message.sent_at)
                            const isMatch = activeMatch === message.id
                            const classes = [
                                "msgr-row",
                                mine ? "mine" : "theirs",
                                groupedWithPrevious ? "grouped-prev" : "",
                                groupedWithNext ? "grouped-next" : "",
                                flashId === message.id || isMatch ? "flash" : "",
                                menuFor === message.id ? "menu-open" : ""
                            ].filter(Boolean).join(" ")

                            return (
                                <div key={message.id}>
                                    {showDate && <div className="msgr-date"><span>{formatMessageDate(message.sent_at)}</span></div>}
                                    <div className={classes} id={`msg-${message.id}`}>
                                        {!mine && (
                                            <span className="msgr-row-avatar">
                                                {!groupedWithNext && <Avatar url={message.sender_avatar_url || avatarUrl} name={otherName} size="sm" />}
                                            </span>
                                        )}
                                        <div
                                            className={`msgr-bubble ${message.deleted ? "deleted" : ""} ${message.attachment_type === "image" && !message.message ? "image-only" : ""}`}
                                            onClick={(event) => {
                                                if (message.deleted || event.target.closest("a,button")) return
                                                event.stopPropagation()
                                                setMenuFor(menuFor === message.id ? null : message.id)
                                            }}
                                        >
                                            {message.deleted ? (
                                                <span className="msgr-deleted-text"><Icon name="ban" size={14} />{t("chat.message.deleted")}</span>
                                            ) : (
                                                <>
                                                    {message.reply_to && (
                                                        <button type="button" className="msgr-quote" onClick={() => jumpToMessage(message.reply_to.id)}>
                                                            <strong>{String(message.reply_to.sender_id) === myId ? t("chat.message.you") : otherName}</strong>
                                                            <span>{messagePreview(message.reply_to)}</span>
                                                        </button>
                                                    )}
                                                    {message.attachment_url && (
                                                        message.attachment_type === "image" ? (
                                                            <ChatImage url={message.attachment_url} name={message.attachment_name || t("chat.attachment.image")} token={token} onOpen={openAttachment} onLoad={handleMediaLoad} />
                                                        ) : (
                                                            <button type="button" className="msgr-file" onClick={() => openAttachment(message.attachment_url)}>
                                                                <span className="msgr-file-icon">{(fileExtension(message.attachment_name) || message.attachment_type || t("chat.attachment.file")).slice(0, 4).toUpperCase()}</span>
                                                                <span className="msgr-file-name">{message.attachment_name || t("chat.attachment.file")}</span>
                                                                <span className="msgr-file-open">{t("chat.attachment.open")}</span>
                                                            </button>
                                                        )
                                                    )}
                                                    {message.message && <div className="msgr-text"><MessageText text={message.message} highlight={query} /></div>}
                                                </>
                                            )}
                                            <span className="msgr-meta">
                                                {message.edited_at && !message.deleted && <em>{t("chat.message.edited")}</em>}
                                                <time dateTime={message.sent_at}>{formatMessageTime(message.sent_at)}</time>
                                                {mine && !message.deleted && (
                                                    <span className={`msgr-ticks ${message.read_at ? "read" : ""}`} title={message.read_at ? t("chat.message.read") : t("chat.message.sent")}>
                                                        <Icon name={message.read_at ? "checks" : "check"} size={15} />
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        {!message.deleted && (
                                            <div className="msgr-actions" role="toolbar" aria-label={t("chat.actions.label")}>
                                                <button type="button" onClick={() => startReply(message)} title={t("chat.actions.reply")} aria-label={t("chat.actions.reply")}><Icon name="reply" size={16} /></button>
                                                {message.message && <button type="button" onClick={() => copyMessage(message)} title={t("chat.actions.copy")} aria-label={t("chat.actions.copy")}><Icon name="file" size={16} /></button>}
                                                {mine ? (
                                                    <>
                                                        {(message.message || message.attachment_url) && <button type="button" onClick={() => startEdit(message)} title={t("chat.actions.edit")} aria-label={t("chat.actions.edit")}><Icon name="pencil" size={16} /></button>}
                                                        <button type="button" className="danger" onClick={() => { setMenuFor(null); setDeleteTarget(message) }} title={t("chat.actions.delete")} aria-label={t("chat.actions.delete")}><Icon name="trash" size={16} /></button>
                                                    </>
                                                ) : (
                                                    <button type="button" className="danger" onClick={() => openReport(message)} title={t("chat.actions.report")} aria-label={t("chat.actions.report")}><Icon name="flag" size={16} /></button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )
                        })}

                        {otherTyping && (
                            <div className="msgr-row theirs">
                                <span className="msgr-row-avatar"><Avatar url={avatarUrl} name={otherName} size="sm" /></span>
                                <div className="msgr-bubble msgr-typing-bubble" aria-label={t("chat.presence.typingName", { name: otherName })}>
                                    <span className="msgr-dots"><i /><i /><i /></span>
                                </div>
                            </div>
                        )}
                    </div>

                    {(!atBottom || newCount > 0) && messages.length > 0 && (
                        <button type="button" className="msgr-jump" onClick={jumpToBottom} aria-label={t("chat.jumpToLatest")}>
                            <Icon name="arrowDown" size={18} />{newCount > 0 && <b>{newCount}</b>}
                        </button>
                    )}

                    {dragOver && <div className="msgr-drop">{t("chat.dropHere")}</div>}

                    <form className="msgr-composer" onSubmit={send}>
                        {(replyTo || editing) && (
                            <div className="msgr-context">
                                <span className="msgr-context-icon" aria-hidden="true"><Icon name={editing ? "pencil" : "reply"} size={16} /></span>
                                <span className="msgr-context-body">
                                    <strong>
                                        {editing
                                            ? t("chat.composer.editing")
                                            : String(replyTo.sender_id) === myId ? t("chat.composer.replyToSelf") : t("chat.composer.replyTo", { name: otherName })}
                                    </strong>
                                    <span>{messagePreview(editing || replyTo)}</span>
                                </span>
                                <button type="button" className="msgr-icon-btn" onClick={cancelComposerMode} aria-label={t("chat.common.cancel")}><Icon name="x" size={17} /></button>
                            </div>
                        )}
                        {pendingFile && (
                            <div className="msgr-attachment-preview">
                                {pendingFile.isImage
                                    ? <img src={pendingFile.url} alt="" />
                                    : <span className="msgr-file-icon">{fileExtension(pendingFile.file.name).slice(0, 4).toUpperCase()}</span>}
                                <span className="msgr-context-body">
                                    <strong>{pendingFile.file.name}</strong>
                                    <span>{formatSize(pendingFile.file.size)}</span>
                                </span>
                                <button type="button" className="msgr-icon-btn" onClick={clearPendingFile} aria-label={t("chat.composer.removeFile")}><Icon name="x" size={17} /></button>
                            </div>
                        )}
                        <div className="msgr-input-row">
                            <input
                                ref={fileInputRef}
                                type="file"
                                hidden
                                accept={ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(",")}
                                onChange={(event) => attachFile(event.target.files?.[0])}
                            />
                            <button type="button" className="msgr-icon-btn" onClick={() => fileInputRef.current?.click()} disabled={Boolean(editing)} aria-label={t("chat.composer.attach")} title={t("chat.composer.attachHint")}>
                                <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.4 3.4 0 014.8 4.8l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </button>
                            <div className="msgr-emoji-wrap">
                                <button type="button" className={`msgr-icon-btn ${emojiOpen ? "active" : ""}`} onClick={() => setEmojiOpen((open) => !open)} aria-label={t("chat.composer.emoji")} aria-expanded={emojiOpen}><Icon name="smile" size={19} /></button>
                                {emojiOpen && (
                                    <div className="msgr-emoji-panel">
                                        {EMOJIS.map((emoji) => <button type="button" key={emoji} onClick={() => insertEmoji(emoji)}>{emoji}</button>)}
                                    </div>
                                )}
                            </div>
                            <textarea
                                ref={textareaRef}
                                rows={1}
                                className="msgr-textarea"
                                placeholder={editing ? t("chat.composer.placeholderEdit") : t("chat.composer.placeholder")}
                                value={text}
                                maxLength={5000}
                                onChange={handleTextChange}
                                onKeyDown={handleComposerKeyDown}
                                onPaste={handlePaste}
                                aria-label={t("chat.composer.textLabel")}
                            />
                            <button type="submit" className="msgr-send" disabled={!canSend} aria-label={editing ? t("chat.composer.save") : t("chat.composer.send")}>
                                {sending ? <span className="msgr-spinner" /> : editing ? <Icon name="check" size={18} strokeWidth={2.5} /> : (
                                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5L4 12z" fill="currentColor" /></svg>
                                )}
                            </button>
                        </div>
                        <div className="msgr-hint">{t("chat.composer.hint")}</div>
                    </form>

                    {notice && (
                        <div className={`msgr-toast ${notice.tone}`} role="status" key={notice.at}>{notice.message}</div>
                    )}
                </section>
            </div>

            {deleteTarget && (
                <div className="msgr-modal-backdrop" onClick={() => setDeleteTarget(null)}>
                    <div className="msgr-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title" onClick={(event) => event.stopPropagation()}>
                        <h3 id="delete-title">{t("chat.delete.title")}</h3>
                        <p>{t("chat.delete.text")}</p>
                        <blockquote>{messagePreview(deleteTarget)}</blockquote>
                        <div className="msgr-modal-actions">
                            <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>{t("chat.common.cancel")}</button>
                            <button type="button" className="btn btn-danger" onClick={confirmDelete} autoFocus>{t("chat.actions.delete")}</button>
                        </div>
                    </div>
                </div>
            )}

            {reportTarget && (
                <div className="msgr-modal-backdrop" onClick={() => setReportTarget(null)}>
                    <form className="msgr-modal" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(event) => event.stopPropagation()} onSubmit={submitReport}>
                        <h3 id="report-title">{t("chat.report.title")}</h3>
                        <blockquote>{messagePreview(reportTarget)}</blockquote>
                        <div className="msgr-reasons">
                            {REPORT_REASONS.map((reason) => (
                                <label key={reason.value} className={reportReason === reason.value ? "active" : ""}>
                                    <input type="radio" name="reason" value={reason.value} checked={reportReason === reason.value} onChange={() => setReportReason(reason.value)} />
                                    {t(reason.labelKey)}
                                </label>
                            ))}
                        </div>
                        <textarea
                            className="input"
                            rows={3}
                            maxLength={1000}
                            placeholder={reportReason === OTHER_REASON ? t("chat.report.detailsRequired") : t("chat.report.detailsOptional")}
                            value={reportDetails}
                            onChange={(event) => setReportDetails(event.target.value)}
                        />
                        <div className="msgr-modal-actions">
                            <button type="button" className="btn btn-secondary" onClick={() => setReportTarget(null)}>{t("chat.common.cancel")}</button>
                            <button type="submit" className="btn btn-danger" disabled={reportSending}>{reportSending ? t("chat.report.sending") : t("chat.report.submit")}</button>
                        </div>
                    </form>
                </div>
            )}
        </AppLayout>
    )
}

function ChatImage({ url, name, token, onOpen, onLoad }) {
    const [src, setSrc] = useState("")
    const [error, setError] = useState(false)
    const [viewerOpen, setViewerOpen] = useState(false)

    useEffect(() => {
        let objectUrl = ""
        let cancelled = false
        const load = async () => {
            try {
                const response = await fetch(API_BASE + url, { headers: { Authorization: `Bearer ${token}` } })
                if (!response.ok) throw new Error(`Image request failed: ${response.status}`)
                const blob = await response.blob()
                if (cancelled) return
                objectUrl = URL.createObjectURL(blob)
                setSrc(objectUrl)
            } catch {
                if (!cancelled) setError(true)
            }
        }
        load()
        return () => {
            cancelled = true
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [token, url])

    if (error) {
        return <button type="button" className="msgr-file" onClick={() => onOpen(url)}><span className="msgr-file-icon">IMG</span><span className="msgr-file-name">{name}</span><span className="msgr-file-open">{t("chat.attachment.open")}</span></button>
    }
    if (!src) return <span className="msgr-image-loading skeleton" aria-label={t("chat.attachment.imageLoading")} />

    return (
        <>
            <button type="button" className="msgr-image" onClick={() => setViewerOpen(true)} aria-label={t("chat.attachment.zoom", { name })}>
                <img src={src} alt={name} onLoad={onLoad} />
            </button>
            {viewerOpen && <ImageViewer images={[src]} index={0} onClose={() => setViewerOpen(false)} onNavigate={() => {}} />}
        </>
    )
}
