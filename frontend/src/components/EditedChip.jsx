// Small "edited" marker for jobs the owner changed after posting.
export default function EditedChip({ editedAt }) {
    if (!editedAt) return null
    return (
        <span className="chip job-edited-chip" title={`Tahrirlangan: ${editedAt}`}>
            Tahrirlangan
        </span>
    )
}
