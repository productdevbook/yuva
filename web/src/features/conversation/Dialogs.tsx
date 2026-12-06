import { lazy, Suspense } from "react"

import { useCurrent } from "@/features/conversation/current"
import type { Dialog } from "@/features/conversation/header/menus"
import type { Message } from "@/lib/api"

const ForwardDialog = lazy(() =>
  import("@/features/conversation/ForwardDialog").then((m) => ({ default: m.ForwardDialog }))
)
const IncidentDialog = lazy(() => import("@/features/conversation/IncidentDialog"))
const DiscussionDialog = lazy(() =>
  import("@/features/docs/discussions/FromConversation").then((m) => ({ default: m.FromConversationDialog }))
)
const IdeaDialog = lazy(() => import("@/features/roadmap/LinkIdeaDialog"))
const IssueDialog = lazy(() => import("@/features/conversation/FeedbackIssueDialog"))

export function Dialogs({ dialog, messages, onClose }: { dialog: Dialog; messages: Message[]; onClose: () => void }) {
  const { c } = useCurrent()
  if (!dialog) return null
  const target =
    dialog.kind === "forward"
      ? messages.find((m) => m.id === dialog.messageId && m.kind === "message" && !m.draft && !m.redacted_at)
      : undefined
  return (
    <Suspense fallback={null}>
      {dialog.kind === "forward" && <ForwardDialog c={c} target={target} messages={messages} onClose={onClose} />}
      {dialog.kind === "incident" && <IncidentDialog id={c.id} onClose={onClose} />}
      {dialog.kind === "discussion" && <DiscussionDialog c={c} messages={messages} onClose={onClose} />}
      {dialog.kind === "idea" && <IdeaDialog c={c} startNew={dialog.fresh} onClose={onClose} />}
      {dialog.kind === "issue" && <IssueDialog c={c} mode={dialog.mode} onClose={onClose} />}
    </Suspense>
  )
}
