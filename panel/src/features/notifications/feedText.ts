import { useLingui } from "@lingui/react/macro"
import {
  AlarmClockIcon,
  AtSignIcon,
  BellRingIcon,
  ClockAlertIcon,
  ForwardIcon,
  MailCheckIcon,
  MailWarningIcon,
  MessagesSquareIcon,
  ThumbsDownIcon,
  UserRoundPlusIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react"

import type { FeedEvent, FeedItem } from "@/features/notifications/queries"
import { scoped } from "@/app/places"
import { formatRelative, formatSpan } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useMinute } from "@/lib/sla"
import { zonedDateTime } from "@/lib/zones"

export const REASONS = [
  "assigned",
  "team",
  "mentions",
  "forwards",
  "followed",
  "returned",
  "ratings",
  "problems",
  "approvals",
  "discussions",
] as const

export type Reason = (typeof REASONS)[number]

export const REASON_EVENTS: Record<Reason, FeedEvent[]> = {
  assigned: ["assigned_to_me"],
  team: ["assigned_to_my_team"],
  mentions: ["mentioned"],
  forwards: ["forward_answer", "mail_forwarded"],
  followed: ["followed_activity"],
  returned: ["snooze_returned"],
  ratings: ["rated_bad"],
  problems: ["sla_breached", "scheduled_send_failed", "reply_failed"],
  approvals: ["broadcast_approval_requested", "broadcast_changes_requested", "broadcast_approved"],
  discussions: ["discussion_post"],
}

export const REASON_ICONS: Record<Reason, LucideIcon> = {
  assigned: UserRoundPlusIcon,
  team: UsersRoundIcon,
  mentions: AtSignIcon,
  forwards: ForwardIcon,
  followed: BellRingIcon,
  returned: AlarmClockIcon,
  ratings: ThumbsDownIcon,
  problems: ClockAlertIcon,
  approvals: MailCheckIcon,
  discussions: MessagesSquareIcon,
}

export const EVENT_ICONS: Record<FeedEvent, LucideIcon> = {
  assigned_to_me: UserRoundPlusIcon,
  assigned_to_my_team: UsersRoundIcon,
  mentioned: AtSignIcon,
  forward_answer: ForwardIcon,
  mail_forwarded: ForwardIcon,
  followed_activity: BellRingIcon,
  snooze_returned: AlarmClockIcon,
  sla_breached: ClockAlertIcon,
  scheduled_send_failed: MailWarningIcon,
  reply_failed: MailWarningIcon,
  rated_bad: ThumbsDownIcon,
  broadcast_approval_requested: MailCheckIcon,
  broadcast_changes_requested: MailWarningIcon,
  broadcast_approved: MailCheckIcon,
  discussion_post: MessagesSquareIcon,
}

export function isReason(v: string | null): v is Reason {
  return REASONS.includes(v as Reason)
}

export function reasonOf(event: FeedEvent): Reason {
  return REASONS.find((r) => REASON_EVENTS[r].includes(event)) ?? "problems"
}

export function useReasonNames(): Record<Reason, string> {
  const { t } = useLingui()
  return {
    assigned: t`Assigned to you`,
    team: t`Assigned to your team`,
    mentions: t`Mentions`,
    forwards: t`Forwards`,
    followed: t`Followed conversations`,
    returned: t`Back from snooze`,
    ratings: t`Bad ratings`,
    problems: t`Missed and failed`,
    approvals: t`Approvals`,
    discussions: t`Discussions`,
  }
}

export function subjectInbox(item: FeedItem) {
  return item.conversation?.inbox_id ?? item.broadcast?.inbox_id
}

export function useFeedHref() {
  const products = useProducts()
  return (item: FeedItem): string | null => {
    if (item.broadcast)
      return scoped(`/broadcasts/${item.broadcast.id}`, productOf(products, item.broadcast.inbox_id)?.id ?? "")
    if (item.discussion)
      return item.discussion.kind === "idea"
        ? `/board/ideas/${item.discussion.id}`
        : `/docs/discussions/${item.discussion.id}`
    if (!item.conversation) return null
    const at = item.event === "reply_failed" && item.message_id ? `?m=${item.message_id}` : ""
    return `/inbox/${item.conversation.id}${at}`
  }
}

export function useSendAt() {
  const { t, i18n } = useLingui()
  const zone = useSession().membership.workspace.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const now = useMinute()
  return (item: FeedItem) => {
    const at = item.broadcast?.send_at
    if (!at || (item.event !== "broadcast_approval_requested" && item.event !== "broadcast_changes_requested"))
      return undefined
    const ahead = Date.parse(at) - now
    const when =
      ahead > 0 && ahead < 7 * 86_400_000 ? formatRelative(at, i18n.locale, now) : zonedDateTime(at, zone, i18n.locale)
    return t`goes out ${when}`
  }
}

export function subjectKey(item: FeedItem) {
  return item.conversation?.id ?? item.broadcast?.id ?? item.discussion?.id ?? item.id
}

export function useContactName() {
  const { t } = useLingui()
  return (item: FeedItem) => item.conversation?.contact.name || item.conversation?.contact.email || t`a contact`
}

export function useSubject() {
  const name = useContactName()
  return (item: FeedItem) =>
    item.broadcast?.name ?? item.discussion?.title ?? (item.conversation?.subject || name(item))
}

export function useSlaText() {
  const { t, i18n } = useLingui()
  const targets = { first_reply: t`first reply`, next_reply: t`next reply`, resolution: t`resolution` }
  return (item: FeedItem) => {
    if (!item.sla) return undefined
    const target = targets[item.sla.target]
    const goal =
      item.sla.target_minutes === undefined
        ? target
        : `${target} ${formatSpan(item.sla.target_minutes * 60, i18n.locale)}`
    return `${item.sla.policy_name} · ${goal}`
  }
}

export function useFeedTitle() {
  const { t } = useLingui()
  const name = useContactName()
  return (item: FeedItem) => {
    const who = item.actor
    const contact = name(item)
    switch (item.event) {
      case "assigned_to_me":
        return who
          ? t`${who} assigned ${contact}’s conversation to you`
          : t`${contact}’s conversation was assigned to you`
      case "assigned_to_my_team":
        return who
          ? t`${who} assigned ${contact}’s conversation to your team`
          : t`${contact}’s conversation was assigned to your team`
      case "mentioned":
        return who ? t`${who} mentioned you` : t`You were mentioned`
      case "forward_answer":
        return who ? t`${who} answered your forward` : t`Your forward was answered`
      case "mail_forwarded":
        return t`A mail filter forwarded ${contact}’s e-mail to you`
      case "followed_activity":
        return who ? t`${who} wrote in ${contact}’s conversation` : t`${contact} wrote in a conversation you follow`
      case "snooze_returned":
        return t`${contact}’s conversation is back from snooze`
      case "sla_breached":
        return t`An SLA target was missed in ${contact}’s conversation`
      case "scheduled_send_failed":
        return t`Your scheduled message to ${contact} was not sent`
      case "reply_failed":
        return who ? t`${who}’s reply to ${contact} was not delivered` : t`A reply to ${contact} was not delivered`
      case "rated_bad":
        return t`${contact} rated a conversation bad`
      case "broadcast_approval_requested": {
        const name = item.broadcast?.name ?? ""
        return who ? t`${who} asks you to approve ${name}` : t`${name} is waiting for your approval`
      }
      case "broadcast_changes_requested": {
        const name = item.broadcast?.name ?? ""
        return who ? t`${who} asks for changes to ${name}` : t`Changes were asked for in ${name}`
      }
      case "broadcast_approved": {
        const name = item.broadcast?.name ?? ""
        return who ? t`${who} approved ${name}` : t`${name} was approved`
      }
      case "discussion_post": {
        const title = item.discussion?.title ?? ""
        return who ? t`${who} wrote in ${title}` : t`New post in ${title}`
      }
    }
  }
}

export function useDay() {
  const { t } = useLingui()
  const now = new Date(useMinute())
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return (iso: string) => {
    const at = Date.parse(iso)
    if (at >= start) return t`Today`
    if (at >= start - 86_400_000) return t`Yesterday`
    if (at >= start - 6 * 86_400_000) return t`This week`
    return t`Earlier`
  }
}
