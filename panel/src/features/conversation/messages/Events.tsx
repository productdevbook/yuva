import { Trans, useLingui } from "@lingui/react/macro"
import { SparklesIcon } from "lucide-react"
import { Fragment, useState } from "react"
import { Link } from "react-router"

import { Marker, MarkerContent } from "@/components/ui/marker"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { Time } from "@/features/conversation/messages/parts"
import { authorKey } from "@/features/conversation/messages/rows"
import { RuleText } from "@/features/conversation/messages/RuleText"
import { RatingMark } from "@/features/conversation/rating"
import type { Message } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

type Props = { m: Message; ctx: ThreadContext }

const automatic = (m: Message) => m.author.type === "bot" || !!m.author.via || !!m.rule

function EventText({ m, ctx }: Props) {
  const { t } = useLingui()
  const text = useEnumText()
  const me = useSession().membership.member_id
  const e = m.event
  if (!e) return null
  const labels = (sign: string, ids?: string[]) =>
    (ids ?? []).map((id) => `${sign}${ctx.labels.find((l) => l.id === id)?.name ?? "?"}`)
  switch (e.type) {
    case "assigned": {
      if (e.assignee_id === me) return e.auto ? t`Assigned to you automatically` : t`Assigned to you`
      const member = e.assignee_id ? ctx.members.get(e.assignee_id) : undefined
      const assignee = member ? memberName(member) : t`Deleted member`
      return e.auto ? <Trans>Assigned automatically to {assignee}</Trans> : <Trans>Assigned to {assignee}</Trans>
    }
    case "unassigned":
      return e.auto ? <Trans>Unassigned automatically</Trans> : <Trans>Unassigned</Trans>
    case "status_changed": {
      const status = text.statusOf(e.status ?? "open", ctx.feedback ? "feedback" : undefined)
      return <Trans>Status: {status}</Trans>
    }
    case "labels_changed":
      return `${t`Labels`}: ${[...labels("+", e.added_labels), ...labels("−", e.removed_labels)].join(", ")}`
    case "rated":
      return e.rating && <RatingMark rating={e.rating} />
    case "broadcast_reply": {
      const { broadcast } = e
      if (!broadcast) return <Trans>Reply to a broadcast</Trans>
      const name = broadcast.name
      return (
        <Trans>
          Reply to <Link to={`/broadcasts/${broadcast.id}`}>{name}</Link>
        </Trans>
      )
    }
    case "feedback_progress":
      return `${t`Progress`}: ${e.feedback_progress ? text.progress[e.feedback_progress] : t`None`}`
    case "macro_applied": {
      const macro = `${t`Macro`}: ${e.macro?.name ?? ""}`
      return e.skipped?.includes("assignee") ? `${macro} (${t`assignee skipped`})` : macro
    }
    case "rule_applied": {
      const rule = m.rule?.name ?? ""
      const types = (e.actions ?? []).filter((a) => a.result === "applied").map((a) => a.type)
      return types.length > 0 ? (
        <RuleText rule={rule} types={types} />
      ) : (
        <Trans>Rule {rule} ran, nothing needed changing</Trans>
      )
    }
    case "moved": {
      const from = ctx.inboxes.find((i) => i.id === e.previous_inbox_id)?.name ?? t`another inbox`
      return <Trans>Moved from {from}</Trans>
    }
    default:
      return null
  }
}

function Actor({ m, ctx }: Props) {
  const { t } = useLingui()
  const me = useSession().membership.member_id
  const author = useAuthorName(m, ctx)
  const type = m.event?.type
  if (m.event?.auto || type === "rule_applied" || type === "broadcast_reply") return null
  if (m.author.type === "system" && !m.rule) return null
  const name = m.author.member_id === me && !m.author.via ? t`You` : author
  return name.trim() ? `${name} · ` : null
}

function AutomaticLine({ m, ctx }: Props) {
  return (
    <TraceLine>
      <TraceIcon>
        <SparklesIcon />
      </TraceIcon>
      <TraceTitle>
        <Actor m={m} ctx={ctx} />
        <EventText m={m} ctx={ctx} />
      </TraceTitle>
      <TraceDescription>
        <Time iso={m.created_at} />
      </TraceDescription>
    </TraceLine>
  )
}

export function EventLine({ m, ctx }: Props) {
  if (automatic(m))
    return (
      <Trace>
        <AutomaticLine m={m} ctx={ctx} />
      </Trace>
    )
  return (
    <Marker>
      <MarkerContent>
        <Actor m={m} ctx={ctx} />
        <EventText m={m} ctx={ctx} />
      </MarkerContent>
      <Time iso={m.created_at} />
    </Marker>
  )
}

function Summary({ items, ctx }: { items: Message[]; ctx: ThreadContext }) {
  return items.map((m, i) => {
    const same = i > 0 && authorKey(items[i - 1]) === authorKey(m)
    return (
      <Fragment key={m.id}>
        {i > 0 && (same ? ", " : "; ")}
        {!same && <Actor m={m} ctx={ctx} />}
        <EventText m={m} ctx={ctx} />
      </Fragment>
    )
  })
}

export function EventLines({ items, ctx }: { items: Message[]; ctx: ThreadContext }) {
  const [open, setOpen] = useState(false)
  if (items.length === 1) return <EventLine m={items[0]} ctx={ctx} />
  const lines = items.map((m) => <EventLine key={m.id} m={m} ctx={ctx} />)
  if (items.every(automatic))
    return (
      <Trace>
        <TraceCollapsible>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <SparklesIcon />
              </TraceIcon>
              <TraceTitle>
                <Summary items={items} ctx={ctx} />
              </TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>{lines}</TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    )
  return (
    <div className="flex flex-col gap-2">
      <Marker render={<button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} />}>
        <MarkerContent className="truncate">
          <Summary items={items} ctx={ctx} />
        </MarkerContent>
        <Time iso={items[items.length - 1].created_at} />
      </Marker>
      {open && lines}
    </div>
  )
}
