import { Trans, useLingui } from "@lingui/react/macro"
import { Fragment, lazy, Suspense, useState } from "react"
import { Link } from "react-router"

import { formatDateTime, useEnumText } from "@/components/common/text"
import { broadcastLink } from "@/features/broadcasts/link"
import { timeOf, useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { authorKey } from "@/features/conversation/messages/rows"
import { RatingMark } from "@/features/conversation/rating"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

const RuleLine = lazy(() => import("@/features/conversation/messages/RuleLine"))

type Props = { m: Message; ctx: ThreadContext }

const lineClass = "m-0 py-1.5 text-caption text-muted-foreground"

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
      const broadcast = e.broadcast
      const name = broadcast?.name
      return broadcast ? (
        <Trans>
          Reply to{" "}
          <Link to={broadcastLink(broadcast.id)} className="font-medium text-muted-foreground hover:underline">
            {name}
          </Link>
        </Trans>
      ) : (
        <Trans>Reply to a broadcast</Trans>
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
      const done = (e.actions ?? []).filter((a) => a.result === "applied").map((a) => a.type)
      return done.length > 0 ? (
        <Suspense fallback={null}>
          <RuleLine rule={rule} done={done} />
        </Suspense>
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
  if (!name.trim()) return null
  return (
    <>
      <span className="font-medium">{name}</span>
      {" · "}
    </>
  )
}

function At({ m }: { m: Message }) {
  const { i18n } = useLingui()
  return (
    <time className="shrink-0" dateTime={m.created_at} title={formatDateTime(m.created_at, i18n.locale)}>
      {timeOf(m.created_at, i18n.locale)}
    </time>
  )
}

export function EventLine({ m, ctx }: Props) {
  return (
    <p className={lineClass} data-testid="event-line">
      <Actor m={m} ctx={ctx} />
      <EventText m={m} ctx={ctx} />
      <span aria-hidden> · </span>
      <At m={m} />
    </p>
  )
}

export function EventLines({ items, ctx }: { items: Message[]; ctx: ThreadContext }) {
  const [open, setOpen] = useState(false)
  if (items.length === 1) return <EventLine m={items[0]} ctx={ctx} />
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex max-w-full items-baseline gap-2 rounded-sm py-1.5 text-start text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="event-lines"
      >
        <span className="min-w-0 truncate">
          {items.map((m, i) => {
            const same = i > 0 && authorKey(items[i - 1]) === authorKey(m)
            return (
              <Fragment key={m.id}>
                {i > 0 && (same ? ", " : "; ")}
                {!same && <Actor m={m} ctx={ctx} />}
                <EventText m={m} ctx={ctx} />
              </Fragment>
            )
          })}
        </span>
        <At m={items[items.length - 1]} />
      </button>
      {open && items.map((m) => <EventLine key={m.id} m={m} ctx={ctx} />)}
    </>
  )
}
