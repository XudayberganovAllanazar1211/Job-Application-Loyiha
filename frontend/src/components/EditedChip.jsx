import { t } from "../i18n/index.js"

// Small "edited" marker for jobs the owner changed after posting.
export default function EditedChip({ editedAt }) {
    if (!editedAt) return null
    return (
        <span className="chip job-edited-chip" title={t("jobs.edited.chipTitle", { date: editedAt })}>
            {t("jobs.edited.chip")}
        </span>
    )
}
