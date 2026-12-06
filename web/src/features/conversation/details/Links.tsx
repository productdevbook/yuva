import { Trans } from "@lingui/react/macro"

import { ImportedChip } from "@/components/common/ImportedChip"
import { Button } from "@/components/ui/button"
import { BroadcastLine } from "@/features/conversation/BroadcastLine"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/parts"
import type { Dialog } from "@/features/conversation/header/menus"
import { IdeaChip } from "@/features/conversation/IdeaChip"
import { RelatedLine } from "@/features/conversation/RelatedLine"
import { conversationPage, PageLine } from "@/features/docs/PageContext"
import { IssueChips } from "@/features/issues/IssueChips"
import { IncidentChips } from "@/features/status/IncidentChips"
import { useConversationIncidents } from "@/features/status/linked"

export function Links({ onDialog }: { onDialog: (dialog: Dialog) => void }) {
  const { c, editable } = useCurrent()
  const incidents = useConversationIncidents(c.id).data ?? []
  const issues = c.issues ?? []
  const feedback = c.kind === "feedback" && editable
  const any =
    !!c.imported ||
    !!c.broadcast_id ||
    !!c.related_conversation_id ||
    !!c.idea ||
    !!conversationPage(c) ||
    incidents.length > 0 ||
    issues.length > 0
  if (!any && !feedback) return null
  return (
    <Section title={<Trans>Links</Trans>} testId="panel-links">
      {any && (
        <div className="flex flex-wrap items-center gap-1.5">
          <PageLine c={c} />
          {c.imported && <ImportedChip at={c.imported.at} />}
          {c.broadcast_id && <BroadcastLine id={c.broadcast_id} />}
          {c.related_conversation_id && <RelatedLine id={c.related_conversation_id} hrefFor={(id) => `/inbox/${id}`} />}
          <IncidentChips conversationId={c.id} items={incidents} />
          {c.idea && <IdeaChip conversationId={c.id} idea={c.idea} />}
          <IssueChips subject={{ kind: "conversation", id: c.id }} items={issues} />
        </div>
      )}
      {feedback && (
        <div className="-ms-2.5 flex flex-wrap">
          <Button variant="plain" size="bar-tall" onClick={() => onDialog({ kind: "idea" })}>
            <Trans>Link to an idea</Trans>
          </Button>
          {!c.idea && (
            <Button variant="plain" size="bar-tall" onClick={() => onDialog({ kind: "idea", fresh: true })}>
              <Trans>New idea from this</Trans>
            </Button>
          )}
          <Button variant="plain" size="bar-tall" onClick={() => onDialog({ kind: "issue", mode: "create" })}>
            <Trans>Create issue</Trans>
          </Button>
          <Button variant="plain" size="bar-tall" onClick={() => onDialog({ kind: "issue", mode: "link" })}>
            <Trans>Link issue</Trans>
          </Button>
        </div>
      )}
    </Section>
  )
}
