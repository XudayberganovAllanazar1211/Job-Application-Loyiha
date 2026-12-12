import { deadlineStatus } from "../deadline"
import { t } from "../i18n/index.js"

// "N kun qoldi" / "Bugun tugaydi" / "Muddati o‘tgan" badge for a job deadline.
export default function DeadlineChip({ deadline }) {
    const status = deadlineStatus(deadline)
    if (!status) return null
    return (
        <span className={`chip job-deadline-chip ${status.tone}`} title={t("jobs.deadline.chipTitle", { date: deadline })}>
            ⏳ {status.label}
        </span>
    )
}
