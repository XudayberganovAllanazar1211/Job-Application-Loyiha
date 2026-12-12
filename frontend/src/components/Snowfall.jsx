import { useEffect, useRef } from "react"
import { useNewYear } from "../newYear"

// Gentle snow over the whole page while New Year mode is on. It never takes clicks,
// pauses in background tabs and stays still for people who ask for reduced motion.
export default function Snowfall() {
    const on = useNewYear()
    const canvasRef = useRef(null)

    useEffect(() => {
        if (!on) return undefined
        const canvas = canvasRef.current
        const context = canvas?.getContext("2d")
        if (!context) return undefined

        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        let width = 0
        let height = 0
        let flakes = []
        let frame = 0
        let last = performance.now()

        const makeFlake = (anywhere) => ({
            x: Math.random() * width,
            y: anywhere ? Math.random() * height : -10,
            radius: 1.4 + Math.random() * 2.4,
            speed: 18 + Math.random() * 42,
            drift: 8 + Math.random() * 18,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.45 + Math.random() * 0.5
        })

        const resize = () => {
            const ratio = Math.min(window.devicePixelRatio || 1, 2)
            width = window.innerWidth
            height = window.innerHeight
            canvas.width = Math.round(width * ratio)
            canvas.height = Math.round(height * ratio)
            context.setTransform(ratio, 0, 0, ratio, 0, 0)
            const count = Math.round(Math.min(140, Math.max(40, (width * height) / 14000)))
            flakes = Array.from({ length: count }, () => makeFlake(true))
        }

        // Pure white flakes vanish on the light cream theme, so there they fade from white
        // into an icy blue edge; on the dark theme they stay white.
        const draw = () => {
            const dark = document.documentElement.dataset.theme === "dark"
            context.clearRect(0, 0, width, height)
            for (const flake of flakes) {
                context.beginPath()
                context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2)
                if (dark) {
                    context.fillStyle = `rgba(255,255,255,${flake.alpha})`
                } else {
                    const glow = context.createRadialGradient(flake.x, flake.y, 0, flake.x, flake.y, flake.radius)
                    glow.addColorStop(0, `rgba(255,255,255,${flake.alpha})`)
                    glow.addColorStop(0.55, `rgba(206,226,242,${flake.alpha})`)
                    glow.addColorStop(1, `rgba(150,186,214,${flake.alpha * 0.9})`)
                    context.fillStyle = glow
                }
                context.fill()
            }
        }

        const step = (now) => {
            const seconds = Math.min(0.05, (now - last) / 1000)
            last = now
            for (const flake of flakes) {
                flake.phase += seconds
                flake.y += flake.speed * seconds
                flake.x += Math.sin(flake.phase) * flake.drift * seconds
                if (flake.y > height + 10) Object.assign(flake, makeFlake(false))
                if (flake.x < -10) flake.x = width + 10
                if (flake.x > width + 10) flake.x = -10
            }
            draw()
            frame = requestAnimationFrame(step)
        }

        const onVisibility = () => {
            cancelAnimationFrame(frame)
            if (!document.hidden && !reduceMotion) {
                last = performance.now()
                frame = requestAnimationFrame(step)
            }
        }

        resize()
        draw()
        if (!reduceMotion) frame = requestAnimationFrame(step)
        window.addEventListener("resize", resize)
        document.addEventListener("visibilitychange", onVisibility)
        return () => {
            cancelAnimationFrame(frame)
            window.removeEventListener("resize", resize)
            document.removeEventListener("visibilitychange", onVisibility)
        }
    }, [on])

    if (!on) return null
    return <canvas ref={canvasRef} className="snowfall" aria-hidden="true" />
}
