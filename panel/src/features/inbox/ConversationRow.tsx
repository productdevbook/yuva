import { Trans, useLingui } from "@lingui/react/macro"
import {
  BotIcon,
  FlagIcon,
  MegaphoneIcon,
  PaperclipIcon,
  PinIcon,
  SparklesIcon,
  StarIcon,
  UserRoundIcon,
} from "lucide-react"
import { Suspense } from "react"

import { useIsPhone } from "@/app/frame"
import { LabelPill } from "@/components/LabelPill"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ReturnedMark } from "@/components/ReturnedMark"
import { SlaBadge } from "@/components/SlaBadge"
import { Wait } from "@/components/Wait"
import { Badge } from "@/components/ui/badge"
import { useDraftText } from "@/features/conversation/drafts"
import { firstName } from "@/features/conversation/firstName"
import { useWatchers } from "@/features/conversation/header/useWatchers"
import { useTrashFacts } from "@/features/conversation/trashFacts"
import { Dot, MessageCount, Row, RowNumber, RowProduct, RowTime, type RowPick } from "@/features/inbox/Row"
import { useReasonText } from "@/features/settings/ai/reasons"
import type { ConversationListItem } from "@/lib/api"
import { useFeedbackCategories } from "@/lib/categories"
import { useDensity } from "@/lib/density"
import { useEnumText, usePreviewText } from "@/lib/enums"
import { formatWait } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { useMinute } from "@/lib/sla"
import { useContactName } from "@/lib/source"
import { useTyping } from "@/lib/typing"
import { cn } from "@/lib/utils"
import { memberName, useChannelMap, useLabels, useMemberMap } from "@/lib/workspace"

const SwipeRow = lazy(() => import("@/features/inbox/SwipeRow").then((m) => ({ default: m.SwipeRow })))

function useHandover(c: ConversationListItem) {
  const { t } = useLingui()
  const reasonText = useReasonText()
  if (c.ai?.state !== "handed_over" || c.status !== "open" || c.trashed_at) return undefined
  return reasonText(c.ai.reason) ?? t`Handed over to the team`
}

function Handover({ reason }: { reason: string }) {
  const { t } = useLingui()
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-primary" title={reason}>
      <SparklesIcon role="img" aria-label={t`AI agent`} className="size-3 shrink-0" />
      <span className="truncate">{reason}</span>
    </span>
  )
}

function Snippet({
  c,
  current,
  title,
  handover,
}: {
  c: ConversationListItem
  current: boolean
  title: boolean
  handover?: string
}) {
  const { t } = useLingui()
  const previewText = usePreviewText()
  const trashFacts = useTrashFacts()
  const draft = useDraftText(c.id)
  const typing = useTyping(c.id).some((a) => a.type === "contact")
  const m = c.last_message
  if (c.trashed_at) return <span className="truncate">{trashFacts(c)}</span>
  if (typing)
    return (
      <span className="truncate font-medium text-good">
        <Trans>typing…</Trans>
      </span>
    )
  if (handover) return <Handover reason={handover} />
  if (draft && !current)
    return (
      <span className="truncate">
        <span className="font-medium text-primary">
          <Trans>Your draft:</Trans>
        </span>{" "}
        {draft}
      </span>
    )
  if (title || !m) return null
  return (
    <span className="flex min-w-0 items-center gap-1">
      {c.has_attachments && <PaperclipIcon aria-label={t`Has attachments`} className="size-3 shrink-0" />}
      {m.author_type === "bot" && <BotIcon className="size-3.5 shrink-0" aria-label={t`Bot`} />}
      <span className="truncate">{previewText(m)}</span>
    </span>
  )
}

function Category({ c }: { c: ConversationListItem }) {
  const { find } = useFeedbackCategories(c.inbox_id)
  return c.feedback ? <Badge variant="outline">{find(c.feedback.category, c.inbox_id).name}</Badge> : null
}

export function Watching({ id }: { id: string }) {
  const { t } = useLingui()
  const w = useWatchers(id)[0]
  if (!w) return null
  const who = firstName(w.name)
  return (
    <span
      className={cn(
        "inline-flex h-[22px] max-w-44 items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        w.typing ? "bg-team text-primary" : "bg-muted text-muted-foreground"
      )}
    >
      <PersonAvatar name={w.name} size="sm" />
      <span className="truncate">{w.typing ? t`${who} is replying` : t`${who} is looking`}</span>
    </span>
  )
}

function AssignWait({ since }: { since: string }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const wait = formatWait(Math.max(60, (now - Date.parse(since)) / 1000), i18n.locale)
  return (
    <span className="inline-flex h-[22px] items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap text-muted-foreground">
      {t`Waiting for assignment · ${wait}`}
    </span>
  )
}

function Assignee({ c }: { c: ConversationListItem }) {
  const { t } = useLingui()
  const member = useMemberMap().get(c.assignee_id ?? "")
  if (member) {
    const name = memberName(member)
    return (
      <span title={t`Assigned to ${name}`} className="flex">
        <PersonAvatar name={name} size="sm" />
      </span>
    )
  }
  if (c.status !== "open" || c.inbox_purpose === "mail") return null
  return (
    <span
      role="img"
      aria-label={t`Unassigned`}
      title={t`Unassigned`}
      className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground"
    >
      <UserRoundIcon className="size-3" />
    </span>
  )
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
  const compact = useDensity() === "compact"
  const phone = useIsPhone()
  const text = useEnumText()
  const previewText = usePreviewText()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const contactName = useContactName()
  const labels = useLabels().data ?? []
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const title = subject || previewText(c.last_message) || t`No messages yet`
  const time = waiting && c.waiting_since ? <Wait since={c.waiting_since} /> : <RowTime at={c.last_activity_at} />
  const mark = "size-3 shrink-0 text-muted-foreground"
  const snippet = <Snippet c={c} current={current} title={!subject} />
  const handover = useHandover(c)
  const answering = c.ai?.state === "handling" && !c.trashed_at && (
    <SparklesIcon role="img" className="size-3 shrink-0 text-primary" aria-label={t`The AI agent is answering`} />
  )
  const row = (
    <Row
      id={c.id}
      to={to}
      label={title}
      title={title}
      unread={c.unread}
      tags={
        <>
          {c.pinned_at && <PinIcon className={mark} aria-label={t`Pinned`} />}
          {c.starred && <StarIcon className={mark} aria-label={t`Starred`} />}
          {answering}
          {handover && <Handover reason={handover} />}
          {c.snooze_returned_at && <ReturnedMark />}
          {c.broadcast_id && <MegaphoneIcon className={mark} aria-label={t`Reply to a broadcast`} />}
          {c.labels.map((id) => {
            const l = labels.find((x) => x.id === id)
            return l ? <LabelPill key={id} name={l.name} color={l.color} /> : null
          })}
          {c.kind === "feedback" && <Category c={c} />}
          {(c.priority === "urgent" || c.priority === "high") && (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                c.priority === "urgent" ? "text-late" : "text-warn"
              )}
            >
              <FlagIcon aria-hidden className="size-3" />
              {text.priority[c.priority]}
            </span>
          )}
        </>
      }
      sub={
        <>
          <RowNumber n={c.number} />
          <Dot />
          <span className="shrink-0 truncate">{name}</span>
          <RowProduct inboxId={c.inbox_id} />
          {channel && (
            <>
              <Dot />
              <span className="shrink-0 truncate">{channel.name}</span>
            </>
          )}
          {(compact ? c.trashed_at : subject || c.trashed_at) && (
            <>
              <Dot />
              {snippet}
            </>
          )}
        </>
      }
      end={
        <>
          <Watching id={c.id} />
          {!c.assignee_id && c.assign_waiting_since && c.status === "open" && (
            <AssignWait since={c.assign_waiting_since} />
          )}
          {c.sla && !c.trashed_at && <SlaBadge sla={c.sla} />}
          <Assignee c={c} />
          <MessageCount n={c.message_count} />
          <span className="flex min-w-14 justify-end">{time}</span>
        </>
      }
      top={
        <>
          <span className={cn("min-w-0 truncate", c.unread ? "font-medium" : "text-muted-foreground")}>{name}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <RowProduct inboxId={c.inbox_id} />
          </span>
          <span className="ms-auto flex shrink-0 items-center gap-1.5 ps-2">
            <MessageCount n={c.message_count} />
            {time}
          </span>
        </>
      }
      phoneSub={
        <>
          {answering}
          {c.snooze_returned_at && <ReturnedMark icon />}
          {c.sla && !c.trashed_at && <SlaBadge sla={c.sla} />}
          <RowNumber n={c.number} />
          <span className="min-w-0 flex-1 truncate">
            <Snippet c={c} current={current} title={!subject} handover={handover} />
          </span>
          <Assignee c={c} />
        </>
      }
      current={current}
      cursor={cursor}
      pick={pick}
    />
  )
  if (!phone || pick.selecting || c.trashed_at) return row
  return (
    <Suspense fallback={row}>
      <SwipeRow c={c}>{row}</SwipeRow>
    </Suspense>
  )
}
