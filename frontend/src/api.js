import { getLanguage, t } from "./i18n/index.js"

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000"

export async function api(path, { method = "GET", body = null, token = "", signal } = {}) {
    try {
        const isFormData = typeof FormData !== "undefined" && body instanceof FormData
        const response = await fetch(API_BASE.replace(/\/$/, "") + path, {
            method,
            headers: {
                ...(!isFormData && body ? { "Content-Type": "application/json" } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                // The server answers messages and notifications in this language.
                "X-Lang": getLanguage()
            },
            body: body ? (isFormData ? body : JSON.stringify(body)) : null,
            signal
        })

        const text = await response.text()
        let data = {}

        try {
            data = text ? JSON.parse(text) : {}
        } catch {
            data = { msg: text || t("common.api.badResponse") }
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
                msg: data?.msg || t("common.api.serverError", { status: response.status })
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
            return { ok: false, msg: t("common.api.cancelled") }
        }
        return { ok: false, msg: t("common.api.offline") }
    }
}