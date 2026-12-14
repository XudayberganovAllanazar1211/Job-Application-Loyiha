import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { t } from "../i18n/index.js"
import Icon from "./Icon"

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")
const MIN_SCALE = 1
const MAX_SCALE = 5
const ZOOM_STEP = 1.4
const RESET_VIEW = { scale: 1, x: 0, y: 0 }

function jobImageSrc(url) {
    if (!url) return ""
    return /^(https?:|blob:|data:)/i.test(url) ? url : API_BASE + url
}

// Zoom to nextScale so the point (clientX, clientY) stays under the cursor/fingers.
// Without a point, zooms around the centre of the stage.
function zoomView(current, nextScale, rect, clientX, clientY) {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale))
    if (scale === MIN_SCALE) return RESET_VIEW
    const ratio = scale / current.scale
    if (!rect || clientX == null) return { scale, x: current.x * ratio, y: current.y * ratio }
    const px = clientX - (rect.left + rect.width / 2)
    const py = clientY - (rect.top + rect.height / 2)
    return { scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio }
}

// Cover image shown at the top of a job card, with a "+N" badge for extra images.
export function JobCardImage({ job }) {
    const cover = job?.image_url || job?.images?.[0]
    if (!cover) return null
    const total = Number(job.image_count ?? job.images?.length ?? 1)
    const extra = total - 1
    return (
        <div className="job-card-image">
            <img src={jobImageSrc(cover)} alt="" loading="lazy" />
            {extra > 0 && <span className="job-card-image-count">+{extra}</span>}
        </div>
    )
}

// Image viewer window: wheel / buttons / double-click / pinch to zoom, drag to pan.
// Also used for chat image attachments (pass their blob: URLs as images).
export function ImageViewer({ images, index, onClose, onNavigate }) {
    const stageRef = useRef(null)
    const pointers = useRef(new Map())
    const gesture = useRef(null)
    const [view, setView] = useState(RESET_VIEW)
    const [dragging, setDragging] = useState(false)
    const count = images.length
    const src = jobImageSrc(images[index])

    const zoomBy = useCallback((factor, clientX, clientY) => {
        setView((current) => zoomView(current, current.scale * factor, stageRef.current?.getBoundingClientRect(), clientX, clientY))
    }, [])

    const go = useCallback(
        (step) => {
            if (count < 2) return
            setView(RESET_VIEW)
            onNavigate((index + step + count) % count)
        },
        [count, index, onNavigate]
    )

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape") onClose()
            else if (event.key === "ArrowRight") go(1)
            else if (event.key === "ArrowLeft") go(-1)
            else if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP)
            else if (event.key === "-") zoomBy(1 / ZOOM_STEP)
            else if (event.key === "0") setView(RESET_VIEW)
        }
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = "hidden"
        window.addEventListener("keydown", onKey)
        return () => {
            document.body.style.overflow = previousOverflow
            window.removeEventListener("keydown", onKey)
        }
    }, [go, onClose, zoomBy])

    // Wheel needs a non-passive listener so the page behind does not scroll.
    useEffect(() => {
        const stage = stageRef.current
        if (!stage) return undefined
        const onWheel = (event) => {
            event.preventDefault()
            zoomBy(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY)
        }
        stage.addEventListener("wheel", onWheel, { passive: false })
        return () => stage.removeEventListener("wheel", onWheel)
    }, [zoomBy])

    const onPointerDown = (event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()]
            gesture.current = { type: "pinch", distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, view }
            setDragging(false)
        } else if (pointers.current.size === 1 && view.scale > 1) {
            gesture.current = { type: "pan", startX: event.clientX, startY: event.clientY, view }
            setDragging(true)
        }
    }

    const onPointerMove = (event) => {
        if (!pointers.current.has(event.pointerId)) return
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        const active = gesture.current
        if (!active) return
        if (active.type === "pinch" && pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()]
            const distance = Math.hypot(a.x - b.x, a.y - b.y)
            setView(zoomView(
                active.view,
                active.view.scale * (distance / active.distance),
                stageRef.current?.getBoundingClientRect(),
                (a.x + b.x) / 2,
                (a.y + b.y) / 2
            ))
        } else if (active.type === "pan") {
            setView({
                ...active.view,
                x: active.view.x + (event.clientX - active.startX),
                y: active.view.y + (event.clientY - active.startY)
            })
        }
    }

    const onPointerUp = (event) => {
        pointers.current.delete(event.pointerId)
        if (pointers.current.size === 0 || gesture.current?.type === "pinch") {
            gesture.current = null
            setDragging(false)
        }
    }

    const onDoubleClick = (event) => {
        if (view.scale > 1) setView(RESET_VIEW)
        else setView(zoomView(view, 2.5, stageRef.current?.getBoundingClientRect(), event.clientX, event.clientY))
    }

    const stop = (event) => event.stopPropagation()

    // A centred window over a dimmed page (not full-screen); clicking outside it closes the viewer.
    return createPortal(
        <div className="image-viewer" role="dialog" aria-modal="true" aria-label={t("create.viewer.label")} onClick={onClose}>
            <div className="image-viewer-window" onClick={stop}>
                <div className="image-viewer-toolbar">
                    <span className="image-viewer-counter">{count > 1 ? `${index + 1} / ${count}` : ""}</span>
                    <div className="image-viewer-actions">
                        <button type="button" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={view.scale <= MIN_SCALE} aria-label={t("create.viewer.zoomOut")} title={`${t("create.viewer.zoomOut")} (−)`}>−</button>
                        <button type="button" className="image-viewer-scale" onClick={() => setView(RESET_VIEW)} title={`${t("create.viewer.actualSize")} (0)`}>{Math.round(view.scale * 100)}%</button>
                        <button type="button" onClick={() => zoomBy(ZOOM_STEP)} disabled={view.scale >= MAX_SCALE} aria-label={t("create.viewer.zoomIn")} title={`${t("create.viewer.zoomIn")} (+)`}>+</button>
                        <a href={src} target="_blank" rel="noopener noreferrer" aria-label={t("create.viewer.openOriginal")} title={t("create.viewer.openOriginalHint")}><Icon name="external" size={18} /></a>
                        <button type="button" onClick={onClose} aria-label={t("create.viewer.close")} title={`${t("create.viewer.close")} (Esc)`}><Icon name="x" size={20} /></button>
                    </div>
                </div>

                <div
                    ref={stageRef}
                    className={`image-viewer-stage${view.scale > 1 ? " zoomed" : ""}${dragging ? " dragging" : ""}`}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onDoubleClick={onDoubleClick}
                >
                    <img
                        src={src}
                        alt=""
                        draggable={false}
                        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
                    />
                    {count > 1 && (
                        <>
                            <button type="button" className="image-viewer-nav prev" onPointerDown={stop} onDoubleClick={stop} onClick={() => go(-1)} aria-label={t("create.viewer.previous")}><Icon name="chevronLeft" size={26} /></button>
                            <button type="button" className="image-viewer-nav next" onPointerDown={stop} onDoubleClick={stop} onClick={() => go(1)} aria-label={t("create.viewer.next")}><Icon name="chevronRight" size={26} /></button>
                        </>
                    )}
                </div>
                <div className="image-viewer-hint">{t("create.viewer.hint")}</div>
            </div>
        </div>,
        document.body
    )
}

// Gallery shown inside the job description; clicking an image opens the zoomable viewer.
export function JobImageGallery({ images }) {
    const [openIndex, setOpenIndex] = useState(null)
    const close = useCallback(() => setOpenIndex(null), [])
    if (!Array.isArray(images) || images.length === 0) return null
    return (
        <>
            <div className="job-detail-gallery">
                {images.map((url, index) => (
                    <button type="button" key={url} onClick={() => setOpenIndex(index)} aria-label={t("create.viewer.openPhoto", { number: index + 1 })}>
                        <img src={jobImageSrc(url)} alt="" loading="lazy" />
                    </button>
                ))}
            </div>
            {openIndex != null && openIndex < images.length && (
                <ImageViewer images={images} index={openIndex} onClose={close} onNavigate={setOpenIndex} />
            )}
        </>
    )
}
