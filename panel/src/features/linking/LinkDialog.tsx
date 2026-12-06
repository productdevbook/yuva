import type { LinkKind } from "@/features/conversation/open"
import { DiscussionDialog } from "@/features/linking/DiscussionDialog"
import { firstLine } from "@/features/linking/firstLine"
import { IdeaDialog } from "@/features/linking/IdeaDialog"
import { IncidentDialog } from "@/features/linking/IncidentDialog"
import { IssueDialog } from "@/features/linking/IssueDialog"
import type { Conversation, Message } from "@/lib/api"

export function LinkDialog({
  kind,
  c,
  messages,
  onClose,
}: {
  kind: LinkKind
  c: Conversation
  messages: Message[]
  onClose: () => void
}) {
  if (kind === "incident") return <IncidentDialog ids={[c.id]} onClose={onClose} />
  if (kind === "idea") return <IdeaDialog c={c} onClose={onClose} />
  if (kind === "discussion") return <DiscussionDialog c={c} messages={messages} onClose={onClose} />
  const text = c.feedback?.text?.trim() ?? ""
  return (
    <IssueDialog
      subject={{ kind: "conversation", id: c.id }}
      draft={{ title: firstLine(text) || c.subject.slice(0, 200), body: text }}
      create={kind === "createIssue"}
      onClose={onClose}
    />
  )
}
