import { Trans, useLingui } from "@lingui/react/macro"
import { MemberAvatar } from "@/components/common"
import { formatDateTime, formatDuration } from "@/components/common/text"
import { useContactPresence } from "@/features/contact/queries"
import { currentRating, RatingMark } from "@/features/conversation/rating"
import { useNow } from "@/hooks/use-now"
import type { Conversation, Message } from "@/lib/api"
import { useViewers } from "@/lib/presence"
import { useSession } from "@/lib/session"
import { useTyping } from "@/lib/typing"
import { useMemberMap } from "@/lib/workspace"

function WaitingFor({ since }: { since: string }) {
  const { t, i18n } = useLingui()
  const now = useNow(30_000)
  const sec = (now - new Date(since).getTime()) / 1000
  const waited = formatDuration(sec, i18n.locale)
  return <>{sec < 60 ? t`Just arrived` : t`Waiting for ${waited}`}</>
}

export function Status({ c, lastInbound }: { c: Conversation; lastInbound?: Message }) {
  const { i18n } = useLingui()
  const { membership } = useSession()
  const members = useMemberMap()
  const presence = useContactPresence(c.contact_id).data
  if (presence?.online) {
    return (
      <span className="inline-flex items-center gap-1.25 text-success" data-testid="contact-online">
        <span className="size-1.5 rounded-full bg-current" />
        <Trans>Online now</Trans>
      </span>
    )
  }
  if (c.status === "open" && c.assignee_id && c.assignee_id !== membership.member_id) {
    const m = members.get(c.assignee_id)
    const name = m ? m.name || m.email : "…"
    return <Trans>With {name}</Trans>
  }
  if (c.status === "open" && !c.assignee_id && c.assign_waiting_since) {
    const since = formatDateTime(c.assign_waiting_since, i18n.locale)
    return (
      <span className="text-warning" data-testid="assign-waiting">
        <Trans>Waiting for an available teammate since {since}</Trans>
      </span>
    )
  }
  if (c.status === "open") {
    const waiting = c.last_message_at && lastInbound && lastInbound.created_at >= c.last_message_at
    return waiting ? <WaitingFor since={lastInbound.created_at} /> : <Trans>Open</Trans>
  }
  if (c.status === "pending") return <Trans>Waiting for the customer</Trans>
  if (c.status === "snoozed" && c.snooze_until) {
    const until = formatDateTime(c.snooze_until, i18n.locale)
    return <Trans>Snoozed until {until}</Trans>
  }
  const rating = currentRating(c)
  return (
    <span className="inline-flex items-center gap-1.5">
      {c.kind === "feedback" ? <Trans>Resolved</Trans> : <Trans>Done</Trans>}
      {rating && <RatingMark rating={rating.rating} comment={rating.comment} />}
    </span>
  )
}

export function Watchers({ conversationId }: { conversationId: string }) {
  const { t } = useLingui()
  const { membership } = useSession()
  const members = useMemberMap()
  const viewers = useViewers(conversationId)
  const typing = useTyping(conversationId)
    .filter((a) => a.type === "member" && a.member_id && a.member_id !== membership.member_id)
    .map((a) => a.member_id!)
  const ids = [...new Set([...typing, ...viewers])]
  return ids.map((id) => {
    const m = members.get(id)
    const full = m ? m.name || m.email : t`A teammate`
    const name = full.trim().split(/\s+/)[0]
    return (
      <span
        key={id}
        className="ms-1 inline-flex items-center gap-1.25 rounded-full border border-mate/35 bg-mate/10 py-0.5 ps-0.5 pe-2 text-caption text-muted-foreground"
        data-testid="viewer-chip"
      >
        <MemberAvatar name={full} className="size-4.5" />
        {typing.includes(id) ? <Trans>{name} is typing…</Trans> : <Trans>{name} is looking</Trans>}
      </span>
    )
  })
}
