import { feedbackDraft } from "@/features/issues/draft"
import IssueDialog from "@/features/issues/IssueDialog"
import type { Conversation } from "@/lib/api"

export default function FeedbackIssueDialog({
  c,
  mode,
  onClose,
}: {
  c: Conversation
  mode: "create" | "link"
  onClose: () => void
}) {
  return (
    <IssueDialog subject={{ kind: "conversation", id: c.id }} mode={mode} draft={feedbackDraft(c)} onClose={onClose} />
  )
}
