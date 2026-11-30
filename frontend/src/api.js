const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000"

export async function api(path, { method = "GET", body = null, token = "", signal } = {}) {
    try {
        const isFormData = typeof FormData !== "undefined" && body instanceof FormData
        const response = await fetch(API_BASE.replace(/\/$/, "") + path, {
            method,
            headers: {
                ...(!isFormData && body ? { "Content-Type": "application/json" } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: body ? (isFormData ? body : JSON.stringify(body)) : null,
            signal
        })

        const text = await response.text()
        let data = {}

        try {
            data = text ? JSON.parse(text) : {}
        } catch {
            data = { msg: text || "Serverdan noto'g'ri javob keldi." }
        }

        if (response.status === 401 && token) {
            localStorage.removeItem("token")
            localStorage.removeItem("user")

            if (!["/login", "/register"].includes(window.location.pathname)) {
                window.location.assign("/login")
            }
        }

        if (!response.ok) {
            return {
                ...data,
                ok: false,
                status: response.status,
                msg: data?.msg || `Server xatosi (${response.status})`
            }
        }

        if (Array.isArray(data)) {
            data.ok = true
            data.status = response.status
            return data
        }

        // Keep a "status" field from the server (e.g. a job's "active") instead of
        // replacing it with the HTTP code; the HTTP code is always in httpStatus.
        return { status: response.status, ...data, ok: true, httpStatus: response.status }
    } catch (error) {
        if (error?.name === "AbortError") {
            return { ok: false, msg: "So'rov bekor qilindi." }
        }
        return { ok: false, msg: "Server bilan bog'lanib bo'lmadi. Backend ishlayotganini tekshiring." }
    }
}