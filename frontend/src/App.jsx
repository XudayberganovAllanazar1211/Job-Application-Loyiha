import { Suspense, lazy } from "react"
import { Navigate, Route, Routes, useLocation } from "react-router-dom"
import Landing from "./pages/Landing"
import { t } from "./i18n/index.js"

// Pages load on demand, so a visitor's first page does not download the whole app
// (the admin panel, the chat, the map picker...).
// After a new deploy an old chunk name can be gone; reload once to fetch the new files.
function lazyPage(load) {
    return lazy(() => load().catch((error) => {
        const key = "finjob-chunk-reload"
        if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, "1")
            window.location.reload()
            return new Promise(() => {})
        }
        throw error
    }).then((module) => {
        sessionStorage.removeItem("finjob-chunk-reload")
        return module
    }))
}

const Login = lazyPage(() => import("./pages/Login"))
const ForgotPassword = lazyPage(() => import("./pages/ForgotPassword"))
const Register = lazyPage(() => import("./pages/Register"))
const Dashboard = lazyPage(() => import("./pages/Dashboard"))
const CreateJob = lazyPage(() => import("./pages/CreateJob"))
const Jobs = lazyPage(() => import("./pages/Jobs"))
const Chat = lazyPage(() => import("./pages/Chat"))
const Conversations = lazyPage(() => import("./pages/Conversations"))
const Rating = lazyPage(() => import("./pages/Rating"))
const Leaderboard = lazyPage(() => import("./pages/Leaderboard"))
const Profile = lazyPage(() => import("./pages/Profile"))
const PublicProfile = lazyPage(() => import("./pages/PublicProfile"))
const PrivacyPolicy = lazyPage(() => import("./pages/PrivacyPolicy"))
const Terms = lazyPage(() => import("./pages/Terms"))
const CommunityRules = lazyPage(() => import("./pages/CommunityRules"))
const Faq = lazyPage(() => import("./pages/Faq"))
const Admin = lazyPage(() => import("./pages/Admin"))
const Appeals = lazyPage(() => import("./pages/Appeals"))
const Payments = lazyPage(() => import("./pages/Payments"))

function PageLoading() {
    return (
        <div className="route-loading" role="status" aria-live="polite">
            <span className="route-loading-bar" aria-hidden="true" />
            <span className="visually-hidden">{t("common.pageLoading")}</span>
        </div>
    )
}

function AdminOnly({ children }) {
    const user = JSON.parse(localStorage.getItem("user") || "null")
    return user?.role === "admin" ? children : <Navigate to="/" replace />
}

function Protected({ children }) {
    const token = localStorage.getItem("token")
    const location = useLocation()

    if (token) return children

    return (
        <Navigate
            to="/login"
            replace
            state={{
                // Login translates the key, so the text follows a language switch.
                messageKey: "auth.gate.signInRequired",
                from: {
                    pathname: location.pathname,
                    search: location.search,
                    hash: location.hash
                }
            }}
        />
    )
}

function PublicOnly({ children }) {
    const token = localStorage.getItem("token")
    return token ? <Navigate to="/" replace /> : children
}

function Home() {
    return localStorage.getItem("token") ? <Dashboard /> : <Landing />
}

export default function App() {
    return (
        <Suspense fallback={<PageLoading />}>
        <Routes>
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/community-rules" element={<CommunityRules />} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
            <Route path="/forgot-password" element={<PublicOnly><ForgotPassword /></PublicOnly>} />
            <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
            <Route path="/" element={<Home />} />
            <Route path="/create" element={<Protected><CreateJob key="create" /></Protected>} />
            <Route path="/jobs/:jobId/edit" element={<Protected><CreateJob key="edit" /></Protected>} />
            {/* Open jobs are public; sending an offer or any other action asks the visitor to sign in. */}
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/chat/:jobId" element={<Protected><Chat /></Protected>} />
            <Route path="/conversations" element={<Protected><Conversations /></Protected>} />
            <Route path="/rating/:jobId" element={<Protected><Rating /></Protected>} />
            <Route path="/payments" element={<Protected><Payments /></Protected>} />
            <Route path="/payments/job/:jobId" element={<Protected><Payments /></Protected>} />
            <Route path="/leaderboard" element={<Protected><Leaderboard /></Protected>} />
            <Route path="/profile" element={<Protected><Profile /></Protected>} />
            <Route path="/appeals" element={<Protected><Appeals /></Protected>} />
            <Route path="/profile/:username" element={<Protected><PublicProfile /></Protected>} />
            <Route path="/profiles/:username" element={<Protected><PublicProfile /></Protected>} />
            <Route path="/admin" element={<Protected><AdminOnly><Admin /></AdminOnly></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
    )
}
