// Small stroke icon set used by the navigation. Icons draw in currentColor,
// so they follow the surrounding text colour (active, hover and dark mode).
const ICONS = {
    home: (
        <>
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V20h5v-6h4v6h5V9.5" />
        </>
    ),
    briefcase: (
        <>
            <rect x="3" y="7" width="18" height="13" rx="2" />
            <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <path d="M3 13h18" />
        </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    wallet: (
        <>
            <rect x="3" y="6" width="18" height="14" rx="2" />
            <path d="M3 10h18" />
            <path d="M16 15h2" />
        </>
    ),
    trophy: (
        <>
            <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
            <path d="M16 5h3v2a3 3 0 0 1-3 3M8 5H5v2a3 3 0 0 0 3 3" />
            <path d="M12 13v4M8 21h8M10 17h4v4h-4z" />
        </>
    ),
    chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12Z" />,
    flag: <path d="M5 21V4h11l-2 4 2 4H5" />,
    shield: (
        <>
            <path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z" />
            <path d="m9 12 2 2 4-4" />
        </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    bell: (
        <>
            <path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4l2-2Z" />
            <path d="M10 21h4" />
        </>
    ),
    user: (
        <>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
        </>
    ),
    lock: (
        <>
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </>
    ),
    file: (
        <>
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
            <path d="M14 3v5h5M9 13h6M9 17h6" />
        </>
    ),
    book: (
        <>
            <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z" />
            <path d="M4 19a2 2 0 0 0 2 2h13" />
        </>
    )
}

export default function Icon({ name, size = 18, strokeWidth = 2, className = "" }) {
    const shape = ICONS[name]
    if (!shape) return null
    return (
        <svg
            className={`icon ${className}`.trim()}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            {shape}
        </svg>
    )
}
