import { deadlineStatus } from "../deadline"

// "N kun qoldi" / "Bugun tugaydi" / "Muddati o‘tgan" badge for a job deadline.
export default function DeadlineChip({ deadline }) {
    const status = deadlineStatus(deadline)
    if (!status) return null
    return (
        <span className={`chip job-deadline-chip ${status.tone}`} title={`Muddat: ${deadline}`}>
            ⏳ {status.label}
        </span>
    )
}
