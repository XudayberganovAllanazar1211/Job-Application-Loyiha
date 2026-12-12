// Every translation file, merged per language. Keys are namespaced ("jobs.title"),
// so the files never overlap; catalog.test.js checks that all languages match.
import uz_common from "./locales/uz/common.js"
import uz_layout from "./locales/uz/layout.js"
import uz_auth from "./locales/uz/auth.js"
import uz_landing from "./locales/uz/landing.js"
import uz_legal from "./locales/uz/legal.js"
import uz_dashboard from "./locales/uz/dashboard.js"
import uz_payments from "./locales/uz/payments.js"
import uz_jobs from "./locales/uz/jobs.js"
import uz_create from "./locales/uz/create.js"
import uz_chat from "./locales/uz/chat.js"
import uz_profile from "./locales/uz/profile.js"
import uz_admin from "./locales/uz/admin.js"
import ru_common from "./locales/ru/common.js"
import ru_layout from "./locales/ru/layout.js"
import ru_auth from "./locales/ru/auth.js"
import ru_landing from "./locales/ru/landing.js"
import ru_legal from "./locales/ru/legal.js"
import ru_dashboard from "./locales/ru/dashboard.js"
import ru_payments from "./locales/ru/payments.js"
import ru_jobs from "./locales/ru/jobs.js"
import ru_create from "./locales/ru/create.js"
import ru_chat from "./locales/ru/chat.js"
import ru_profile from "./locales/ru/profile.js"
import ru_admin from "./locales/ru/admin.js"
import en_common from "./locales/en/common.js"
import en_layout from "./locales/en/layout.js"
import en_auth from "./locales/en/auth.js"
import en_landing from "./locales/en/landing.js"
import en_legal from "./locales/en/legal.js"
import en_dashboard from "./locales/en/dashboard.js"
import en_payments from "./locales/en/payments.js"
import en_jobs from "./locales/en/jobs.js"
import en_create from "./locales/en/create.js"
import en_chat from "./locales/en/chat.js"
import en_profile from "./locales/en/profile.js"
import en_admin from "./locales/en/admin.js"

export const NAMESPACES = ["common", "layout", "auth", "landing", "legal", "dashboard", "payments", "jobs", "create", "chat", "profile", "admin"]

export const catalogs = {
    uz: { ...uz_common, ...uz_layout, ...uz_auth, ...uz_landing, ...uz_legal, ...uz_dashboard, ...uz_payments, ...uz_jobs, ...uz_create, ...uz_chat, ...uz_profile, ...uz_admin },
    ru: { ...ru_common, ...ru_layout, ...ru_auth, ...ru_landing, ...ru_legal, ...ru_dashboard, ...ru_payments, ...ru_jobs, ...ru_create, ...ru_chat, ...ru_profile, ...ru_admin },
    en: { ...en_common, ...en_layout, ...en_auth, ...en_landing, ...en_legal, ...en_dashboard, ...en_payments, ...en_jobs, ...en_create, ...en_chat, ...en_profile, ...en_admin }
}
