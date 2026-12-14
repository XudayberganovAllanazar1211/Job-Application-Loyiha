import { useEffect, useRef, useState } from "react"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import { api } from "../api"
import Icon from "./Icon"
import { useNow } from "../useNow"
import BrandLogo from "./BrandLogo"
import LanguageSwitcher from "./LanguageSwitcher"
import { getLocale, t } from "../i18n/index.js"
import { toggleNewYear, useNewYear } from "../newYear"
import { usePoller } from "../chat/usePoller.js"

// Labels are translation keys; t() runs during render so they follow the chosen language.
const navItems = [
    ["/", "layout.nav.home", "home"],
    ["/jobs", "layout.nav.jobs", "briefcase"],
    ["/create", "layout.nav.postShort", "plus"],
    ["/payments", "layout.nav.payments", "wallet"],
    ["/leaderboard", "layout.nav.leaderboard", "trophy"]
]

// Visitors without an account can read these pages.
const guestMastheadItems = [
    ["/", "layout.nav.home"],
    ["/jobs", "layout.nav.jobs"],
    ["/faq", "layout.legal.faq"]
]

// Desktop masthead links. "Post a job" is a separate call-to-action button.
const mastheadItems = [
    ["/", "layout.nav.home"],
    ["/jobs", "layout.nav.jobs"],
    ["/conversations", "layout.nav.chats"],
    ["/payments", "layout.nav.payments"],
    ["/leaderboard", "layout.nav.leaderboard"]
]

export default function AppLayout({ title, subtitle, children, fullBleed = false, hideHeader = false }) {
    const navigate = useNavigate()
    const location = useLocation()
    const [theme, setTheme] = useState(() => localStorage.getItem("finjob-theme") || "light")
    const newYear = useNewYear()
    const [notifications, setNotifications] = useState([])
    const [unreadNotifications, setUnreadNotifications] = useState(0)
    const [unreadMessages, setUnreadMessages] = useState(0)
    const [showNotifications, setShowNotifications] = useState(false)
    const [showMobileMenu, setShowMobileMenu] = useState(false)
    const [showAccountMenu, setShowAccountMenu] = useState(false)
    const notificationRef = useRef(null)
    const accountRef = useRef(null)
    const token = localStorage.getItem("token") || ""
    const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "null"))
    const isAdmin = user?.role === "admin"
    const mobileNavItems = [navItems[0], navItems[2], navItems[1], navItems[3]]
    // After signing in, the visitor returns to the page they were looking at.
    const signInState = { from: { pathname: location.pathname, search: location.search, hash: location.hash } }
    const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username || t("layout.account.guest")
    const initials = fullName.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()
    const avatarSrc = user?.avatar_url
        ? (user.avatar_url.startsWith("http://") || user.avatar_url.startsWith("https://")
            ? user.avatar_url
            : (import.meta.env.VITE_API_URL || "http://localhost:5000") + user.avatar_url)
        : ""

    useEffect(() => {
        document.documentElement.dataset.theme = theme
        localStorage.setItem("finjob-theme", theme)
    }, [theme])

    useEffect(() => {
        let alive = true
        const loadCurrentProfile = async () => {
            if (!token) return
            const profile = await api("/profile", { token })
            if (alive && profile?.id) {
                setUser(profile)
                localStorage.setItem("user", JSON.stringify(profile))
                localStorage.setItem("foydalanuvchi", JSON.stringify(profile))
            }
        }
        loadCurrentProfile()
        return () => {
            alive = false
        }
    }, [token])

    // Background refreshes pause while the tab is hidden and back off when the server is unreachable.
    usePoller(async () => {
        const result = await api("/notifications", { token })
        if (result?.items) {
            setNotifications(result.items)
            setUnreadNotifications(Number(result.unread || 0))
        }
        return Boolean(result?.ok)
    }, 30000, { enabled: Boolean(token) })

    const now = useNow(60000)
    const formatNotificationTime = (dateString) => {
        if (!dateString) return t("layout.time.unknown")
        const value = new Date(String(dateString).replace(" ", "T"))
        if (Number.isNaN(value.getTime())) return t("layout.time.unknown")
        const seconds = Math.max(0, Math.floor((now - value.getTime()) / 1000))
        if (seconds < 60) return t("layout.time.justNow")
        const minutes = Math.floor(seconds / 60)
        if (minutes < 60) return t("layout.time.minutesAgo", { count: minutes })
        const hours = Math.floor(minutes / 60)
        if (hours < 24) return t("layout.time.hoursAgo", { count: hours })
        const days = Math.floor(hours / 24)
        if (days < 7) return t("layout.time.daysAgo", { count: days })
        return value.toLocaleDateString(getLocale(), { day: "2-digit", month: "short" })
    }

    // "Online" only while the page is actually open in front of the user.
    usePoller(async () => Boolean((await api("/presence", { method: "POST", token }))?.ok), 30000, { enabled: Boolean(token) })

    usePoller(async () => {
        const result = await api("/messages/unread-count", { token })
        if (result?.ok) setUnreadMessages(Number(result.unread || 0))
        return Boolean(result?.ok)
    }, 15000, { enabled: Boolean(token) })

    // Close the mobile menu whenever the page changes (adjusting state during render).
    const [menuPath, setMenuPath] = useState(location.pathname)
    if (menuPath !== location.pathname) {
        setMenuPath(location.pathname)
        setShowMobileMenu(false)
        setShowAccountMenu(false)
    }

    useEffect(() => {
        if (!showAccountMenu) return
        // Move focus into the menu so keyboard users land on its first item.
        accountRef.current?.querySelector(".account-menu [role^='menuitem']")?.focus()
        const closeOnOutside = (event) => {
            if (accountRef.current && !accountRef.current.contains(event.target)) setShowAccountMenu(false)
        }
        const closeOnEscape = (event) => {
            if (event.key === "Escape") {
                setShowAccountMenu(false)
                accountRef.current?.querySelector(".account-trigger")?.focus()
            }
        }
        document.addEventListener("mousedown", closeOnOutside)
        document.addEventListener("keydown", closeOnEscape)
        return () => {
            document.removeEventListener("mousedown", closeOnOutside)
            document.removeEventListener("keydown", closeOnEscape)
        }
    }, [showAccountMenu])

    useEffect(() => {
        if (!showNotifications) return
        const closeOnOutside = (event) => {
            if (notificationRef.current && !notificationRef.current.contains(event.target)) {
                setShowNotifications(false)
            }
        }
        const closeOnEscape = (event) => {
            if (event.key === "Escape") setShowNotifications(false)
        }
        document.addEventListener("mousedown", closeOnOutside)
        document.addEventListener("keydown", closeOnEscape)
        return () => {
            document.removeEventListener("mousedown", closeOnOutside)
            document.removeEventListener("keydown", closeOnEscape)
        }
    }, [showNotifications])

    // Opening the panel no longer marks everything as read; each notification is
    // marked when it is opened, or all at once with the "mark all as read" button.
    const mobileSheetRef = useRef(null)
    const mobileMenuButtonRef = useRef(null)
    useEffect(() => {
        if (!showMobileMenu) return
        const sheet = mobileSheetRef.current
        sheet?.querySelector("button, a")?.focus()
        const button = mobileMenuButtonRef.current
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                setShowMobileMenu(false)
                button?.focus()
                return
            }
            // Keep Tab inside the open sheet (it is a modal dialog).
            if (event.key !== "Tab" || !sheet) return
            const items = [...sheet.querySelectorAll("a[href], button:not([disabled]), select")]
            if (!items.length) return
            const first = items[0]
            const last = items[items.length - 1]
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
            }
        }
        document.addEventListener("keydown", onKeyDown)
        return () => document.removeEventListener("keydown", onKeyDown)
    }, [showMobileMenu])

    // Arrow keys move between the account menu's items.
    const onAccountMenuKeyDown = (event) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
        const items = [...event.currentTarget.querySelectorAll("[role^='menuitem']")]
        if (!items.length) return
        event.preventDefault()
        const index = items.indexOf(document.activeElement)
        const next = event.key === "Home" ? 0
            : event.key === "End" ? items.length - 1
                : event.key === "ArrowDown" ? (index + 1) % items.length
                    : (index - 1 + items.length) % items.length
        items[next].focus()
    }

    const openNotifications = () => {
        setShowNotifications((value) => !value)
    }

    const openNotification = async (item) => {
        setShowNotifications(false)
        if (!item.is_read) {
            setNotifications((items) => items.map((entry) => (entry.id === item.id ? { ...entry, is_read: 1 } : entry)))
            setUnreadNotifications((count) => Math.max(0, count - 1))
            const result = await api(`/notifications/${item.id}/read`, { method: "POST", token })
            if (result?.ok && Number.isFinite(Number(result.unread))) setUnreadNotifications(Number(result.unread))
        }
        if (item.link) navigate(item.link)
    }

    const markAllNotificationsRead = async () => {
        setUnreadNotifications(0)
        setNotifications((items) => items.map((item) => ({ ...item, is_read: 1 })))
        await api("/notifications/read", { method: "POST", token })
    }

    const logout = () => {
        const sessionToken = localStorage.getItem("token") || ""

        // Log the user out locally immediately, without waiting for the server.
        localStorage.removeItem("token")
        localStorage.removeItem("user")
        localStorage.removeItem("foydalanuvchi")

        setUser(null)
        setNotifications([])
        setUnreadNotifications(0)
        setUnreadMessages(0)
        setShowNotifications(false)
        setShowMobileMenu(false)

        navigate("/login", { replace: true })

        // Revoke the session on the backend in the background.
        if (sessionToken) {
            void api("/logout", { method: "POST", token: sessionToken })
        }
    }

    const notificationsMenu = (
        <div className="notification-wrap" ref={notificationRef}>
            <button className="masthead-icon-btn notification-button" type="button" onClick={openNotifications} aria-label={t("layout.notifications.title")} aria-expanded={showNotifications}>
                <span className="notification-icon" aria-hidden="true"><Icon name="bell" size={18} /></span>
                {unreadNotifications > 0 && <b>{unreadNotifications > 99 ? "99+" : unreadNotifications}</b>}
            </button>
            {showNotifications && (
                <div className="notification-panel">
                    <div className="notification-head">
                        <div><strong>{t("layout.notifications.title")}</strong><span>{unreadNotifications > 0 ? t("layout.notifications.unread", { count: unreadNotifications }) : t("layout.notifications.allRead")}</span></div>
                        <div className="notification-head-actions">
                            {unreadNotifications > 0 && (
                                <button type="button" className="notification-mark-all" onClick={markAllNotificationsRead}>{t("layout.notifications.markAllRead")}</button>
                            )}
                            <button type="button" aria-label={t("layout.close")} onClick={() => setShowNotifications(false)}><Icon name="x" size={16} /></button>
                        </div>
                    </div>
                    <div className="notification-list">
                        {notifications.length ? notifications.slice(0, 20).map((item) => (
                            <button key={item.id} type="button" className={item.is_read ? "notification-item" : "notification-item unread"} onClick={() => openNotification(item)}>
                                <strong>{!item.is_read && <span className="notification-dot" aria-label={t("layout.notifications.unreadDot")} />}{item.title}</strong><span>{item.message}</span><small>{formatNotificationTime(item.created_at)}</small>
                            </button>
                        )) : <div className="notification-empty">{t("layout.notifications.empty")}</div>}
                    </div>
                </div>
            )}
        </div>
    )

    return (
        <div className="app-frame">
            <a className="skip-link" href="#main-content">{t("layout.skipToContent")}</a>
            <header className="masthead">
                <div className="masthead-inner">
                    <NavLink to="/" className="masthead-brand" aria-label={t("layout.brandHome")}>
                        <span className="brand-badge"><BrandLogo size={34} /></span>
                        <span className="masthead-brand-name">FinJob</span>
                    </NavLink>

                    <nav className="masthead-nav" aria-label={t("layout.nav.mainLabel")}>
                        {(token ? mastheadItems : guestMastheadItems).map(([to, labelKey]) => (
                            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `masthead-link ${isActive || (to === "/conversations" && location.pathname.startsWith("/chat")) ? "active" : ""}`}>
                                {t(labelKey)}
                                {to === "/conversations" && unreadMessages > 0 && (
                                    <span className="masthead-badge">{unreadMessages > 99 ? "99+" : unreadMessages}</span>
                                )}
                            </NavLink>
                        ))}
                    </nav>

                    {!token ? (
                        <div className="masthead-actions">
                            <LanguageSwitcher className="masthead-lang" />
                            <NavLink to="/login" state={signInState} className="btn btn-secondary masthead-guest-btn">{t("layout.guest.signIn")}</NavLink>
                            <NavLink to="/register" className="btn btn-primary masthead-cta">{t("layout.guest.register")}</NavLink>
                        </div>
                    ) : (
                    <div className="masthead-actions">
                        <button type="button" className="btn btn-primary masthead-cta" onClick={() => navigate("/create")}>
                            <Icon name="plus" size={16} /> <span>{t("layout.nav.post")}</span>
                        </button>
                        {notificationsMenu}
                        <div className="account-wrap" ref={accountRef}>
                            <button
                                type="button"
                                className="account-trigger"
                                onClick={() => setShowAccountMenu((value) => !value)}
                                aria-haspopup="menu"
                                aria-expanded={showAccountMenu}
                                aria-label={t("layout.account.menu")}
                            >
                                <span className="topbar-avatar">{avatarSrc ? <img src={avatarSrc} alt="" /> : initials}</span>
                            </button>
                            {showAccountMenu && (
                                <div className="account-menu" role="menu" aria-label={t("layout.account.menu")} onKeyDown={onAccountMenuKeyDown}>
                                    <div className="account-menu-head">
                                        <span className="sidebar-user-avatar">{avatarSrc ? <img src={avatarSrc} alt="" /> : initials}</span>
                                        <div>
                                            <strong>{fullName}</strong>
                                            <span>{user?.email || (isAdmin ? t("layout.account.roleAdmin") : t("layout.account.roleUser"))}</span>
                                        </div>
                                    </div>
                                    <div className="account-menu-group">
                                        <NavLink to="/profile" role="menuitem" className="account-menu-item"><Icon name="user" size={16} /> {t("layout.nav.profile")}</NavLink>
                                        <NavLink to="/appeals" role="menuitem" className="account-menu-item"><Icon name="flag" size={16} /> {t("layout.nav.appeals")}</NavLink>
                                        {isAdmin && <NavLink to="/admin" role="menuitem" className="account-menu-item"><Icon name="shield" size={16} /> {t("layout.nav.admin")}</NavLink>}
                                        <button type="button" role="menuitem" className="account-menu-item" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                                            <span className="theme-toggle-indicator" aria-hidden="true"></span>
                                            {theme === "dark" ? t("layout.theme.light") : t("layout.theme.dark")}
                                        </button>
                                        <button type="button" role="menuitemcheckbox" aria-checked={newYear} className="account-menu-item" onClick={toggleNewYear}>
                                            <Icon name="tree" size={16} />
                                            {newYear ? t("common.newYear.turnOff") : t("common.newYear.turnOn")}
                                        </button>
                                        <div className="account-menu-item account-menu-lang">
                                            <LanguageSwitcher />
                                        </div>
                                    </div>
                                    <div className="account-menu-legal">
                                        <NavLink to="/faq">{t("layout.legal.faq")}</NavLink>
                                        <NavLink to="/privacy">{t("layout.legal.privacy")}</NavLink>
                                        <NavLink to="/terms">{t("layout.legal.terms")}</NavLink>
                                        <NavLink to="/community-rules">{t("layout.legal.rules")}</NavLink>
                                    </div>
                                    <button type="button" role="menuitem" className="account-menu-item account-menu-logout" onClick={logout}>{t("layout.account.signOut")}</button>
                                </div>
                            )}
                        </div>
                    </div>
                    )}
                </div>
            </header>

            {token ? <nav className="mobile-nav" aria-label={t("layout.nav.mobileLabel")}>
                {mobileNavItems.map(([to, labelKey, icon]) => (
                    <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
                        <span className="mobile-nav-icon"><Icon name={icon} size={20} /></span>
                        <span className="mobile-nav-label">{t(labelKey)}</span>
                    </NavLink>
                ))}
                <button
                    type="button"
                    ref={mobileMenuButtonRef}
                    className={`mobile-nav-item mobile-nav-menu-button ${showMobileMenu ? "active" : ""}`}
                    aria-expanded={showMobileMenu}
                    aria-controls="finjob-mobile-menu"
                    onClick={() => setShowMobileMenu((value) => !value)}
                >
                    <span className="mobile-nav-icon"><Icon name="menu" size={20} /></span>
                    <span className="mobile-nav-label">{t("layout.mobile.menu")}</span>
                </button>
            </nav> : <nav className="mobile-nav mobile-nav-guest" aria-label={t("layout.nav.mobileLabel")}>
                <NavLink to="/" end className="mobile-nav-item"><span className="mobile-nav-icon"><Icon name="home" size={20} /></span><span className="mobile-nav-label">{t("layout.nav.home")}</span></NavLink>
                <NavLink to="/jobs" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}><span className="mobile-nav-icon"><Icon name="briefcase" size={20} /></span><span className="mobile-nav-label">{t("layout.nav.jobs")}</span></NavLink>
                <NavLink to="/login" state={signInState} className="mobile-nav-item"><span className="mobile-nav-icon"><Icon name="user" size={20} /></span><span className="mobile-nav-label">{t("layout.guest.signIn")}</span></NavLink>
            </nav>}
            {token && showMobileMenu && (
                <div className="mobile-menu-backdrop" onClick={() => setShowMobileMenu(false)}>
                    <div id="finjob-mobile-menu" ref={mobileSheetRef} className="mobile-menu-sheet" role="dialog" aria-modal="true" aria-label={t("layout.mobile.sheetLabel")} onClick={(event) => event.stopPropagation()}>
                        <div className="mobile-menu-head">
                            <h2>{t("layout.mobile.title")}</h2>
                            <button type="button" className="mobile-menu-close" onClick={() => setShowMobileMenu(false)} aria-label={t("layout.mobile.close")}><Icon name="x" size={18} /></button>
                        </div>
                        <div className="mobile-menu-grid">
                            <NavLink to="/conversations" className="mobile-menu-link"><Icon name="chat" /> <span>{t("layout.nav.chats")}{unreadMessages > 0 ? ` (${unreadMessages})` : ""}</span></NavLink>
                            <NavLink to="/leaderboard" className="mobile-menu-link"><Icon name="trophy" /> <span>{t("layout.nav.leaderboard")}</span></NavLink>
                            <NavLink to="/profile" className="mobile-menu-link"><Icon name="user" /> <span>{t("layout.nav.profile")}</span></NavLink>
                            <NavLink to="/appeals" className="mobile-menu-link"><Icon name="flag" /> <span>{t("layout.nav.appeals")}</span></NavLink>
                            {isAdmin && <NavLink to="/admin" className="mobile-menu-link"><Icon name="shield" /> <span>{t("layout.nav.admin")}</span></NavLink>}
                            <NavLink to="/faq" className="mobile-menu-link"><Icon name="book" /> <span>{t("layout.legal.faq")}</span></NavLink>
                            <NavLink to="/privacy" className="mobile-menu-link"><Icon name="lock" /> <span>{t("layout.legal.privacy")}</span></NavLink>
                            <NavLink to="/terms" className="mobile-menu-link"><Icon name="file" /> <span>{t("layout.legal.terms")}</span></NavLink>
                            <NavLink to="/community-rules" className="mobile-menu-link"><Icon name="book" /> <span>{t("layout.legal.rules")}</span></NavLink>
                        </div>
                        <button type="button" className="btn btn-secondary mobile-menu-theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                            {theme === "dark" ? t("layout.theme.light") : t("layout.theme.dark")}
                        </button>
                        <button type="button" className="btn btn-secondary mobile-menu-theme" aria-pressed={newYear} onClick={toggleNewYear}>
                            <Icon name="tree" size={16} />{newYear ? t("common.newYear.turnOff") : t("common.newYear.turnOn")}
                        </button>
                        <LanguageSwitcher className="mobile-menu-lang" />
                        <button type="button" className="btn btn-danger mobile-menu-logout" onClick={logout}>{t("layout.account.signOut")}</button>
                    </div>
                </div>
            )}

            <main id="main-content" tabIndex={-1} className={`app-main ${fullBleed ? "app-main-full" : ""}`}>
                {/* Full-bleed pages (the messenger) fill the screen: no big title or footer. */}
                <header className={`page-header ${fullBleed || hideHeader ? "visually-hidden" : ""}`}>
                    <div className="page-head">
                        <h1 className="page-title">{title}</h1>
                        {subtitle && <p className="page-subtitle">{subtitle}</p>}
                    </div>
                </header>
                <div className="page-body">
                    {children}
                </div>
                {!fullBleed && <footer className="app-footer">
                    <span className="app-footer-brand">FinJob</span>
                    <nav className="app-footer-links" aria-label={t("layout.legal.label")}>
                        <NavLink to="/faq">{t("layout.legal.faq")}</NavLink>
                        <NavLink to="/privacy">{t("layout.legal.privacy")}</NavLink>
                        <NavLink to="/terms">{t("layout.legal.terms")}</NavLink>
                        <NavLink to="/community-rules">{t("layout.legal.rules")}</NavLink>
                    </nav>
                    <span className="app-footer-copy">© {new Date().getFullYear()} FinJob</span>
                </footer>}
            </main>
        </div>
    )
}
