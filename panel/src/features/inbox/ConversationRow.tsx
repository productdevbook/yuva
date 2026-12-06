import { Trans, useLingui } from "@lingui/react/macro"
import { BotIcon, MegaphoneIcon, PinIcon, StarIcon } from "lucide-react"

import { SlaBadge } from "@/components/SlaBadge"
import { Wait } from "@/components/Wait"
import { Badge } from "@/components/ui/badge"
import { useDraftText } from "@/features/conversation/drafts"
import { useTrashFacts } from "@/features/conversation/trashFacts"
import { Row, type RowPick } from "@/features/inbox/Row"
import type { ConversationListItem } from "@/lib/api"
import { useFeedbackCategories } from "@/lib/categories"
import { usePreviewText } from "@/lib/enums"
import { useContactName } from "@/lib/source"
import { useTyping } from "@/lib/typing"
import { useChannelMap } from "@/lib/workspace"

function Snippet({ c, current }: { c: ConversationListItem; current: boolean }) {
  const { t } = useLingui()
  const previewText = usePreviewText()
  const trashFacts = useTrashFacts()
  const draft = useDraftText(c.id)
  const typing = useTyping(c.id).some((a) => a.type === "contact")
  const m = c.last_message
  if (c.trashed_at) return trashFacts(c)
  if (typing) return <Trans>typing…</Trans>
  if (draft && !current)
    return (
      <>
        <span className="font-medium text-foreground">
          <Trans>Draft:</Trans>
        </span>{" "}
        {draft}
      </>
    )
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  if (subject) return subject
  if (!m) return t`No messages yet`
  return (
    <>
      {m.author_type === "bot" && <BotIcon className="me-1 inline size-3.5" aria-label={t`Bot`} />}
      {previewText(m)}
    </>
  )
}

function Category({ c }: { c: ConversationListItem }) {
  const { find } = useFeedbackCategories(c.inbox_id)
  return c.feedback ? <Badge variant="outline">{find(c.feedback.category, c.inbox_id).name}</Badge> : null
}

export function ConversationRow({
  c,
  to,
  waiting,
  current,
  cursor,
  pick,
}: {
  c: ConversationListItem
  to: string
  waiting: boolean
  current: boolean
  cursor: boolean
  pick: RowPick
}) {
  const { t } = useLingui()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const contactName = useContactName()
  const feedback = c.kind === "feedback"
  const mark = "size-3 shrink-0 self-center text-muted-foreground"
  return (
    <Row
      id={c.id}
      to={to}
      name={contactName(c, channel, c.contact.name, c.contact.email)}
      inboxId={c.inbox_id}
      at={waiting && c.waiting_since ? <Wait since={c.waiting_since} /> : c.last_activity_at}
      text={<Snippet c={c} current={current} />}
      unread={c.unread}
      marks={
        <>
          {c.pinned_at && <PinIcon className={mark} aria-label={t`Pinned`} />}
          {c.starred && <StarIcon className={mark} aria-label={t`Starred`} />}
          {c.broadcast_id && <MegaphoneIcon className={mark} aria-label={t`Reply to a broadcast`} />}
        </>
      }
      trail={
        <>
          {feedback && <Category c={c} />}
          {c.sla && <SlaBadge sla={c.sla} />}
        </>
      }
      current={current}
      cursor={cursor}
      pick={pick}
    />
  )
}
