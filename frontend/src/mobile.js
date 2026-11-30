// On narrow screens the job details panel sits below the job list, so after a
// job is tapped we scroll the panel into view; otherwise nothing seems to happen.
export function revealOnNarrowScreen(selector, maxWidth = 860) {
    if (typeof window === "undefined" || !window.matchMedia(`(max-width: ${maxWidth}px)`).matches) return
    requestAnimationFrame(() => {
        document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" })
    })
}
