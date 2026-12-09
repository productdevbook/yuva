import { useLingui } from "@lingui/react/macro"
import {
  AtSignIcon,
  ClockAlertIcon,
  ForwardIcon,
  MailCheckIcon,
  MailWarningIcon,
  MessagesSquareIcon,
  UserRoundPlusIcon,
  type LucideIcon,
} from "lucide-react"

import type { FeedEvent, FeedItem } from "@/features/notifications/queries"
import { useMinute } from "@/lib/sla"

export const REASONS = ["assigned", "mentions", "forwards", "problems"] as const

export type Reason = (typeof REASONS)[number]

export const REASON_EVENTS: Record<Reason, FeedEvent[]> = {
  assigned: ["assigned_to_me"],
  mentions: ["mentioned"],
  forwards: ["forward_answer", "mail_forwarded"],
  problems: ["sla_breached", "scheduled_send_failed"],
}

export const REASON_ICONS: Record<Reason, LucideIcon> = {
  assigned: UserRoundPlusIcon,
  mentions: AtSignIcon,
  forwards: ForwardIcon,
  problems: ClockAlertIcon,
}

export const EVENT_ICONS: Record<FeedEvent, LucideIcon> = {
  assigned_to_me: UserRoundPlusIcon,
  mentioned: AtSignIcon,
  forward_answer: ForwardIcon,
  mail_forwarded: ForwardIcon,
  sla_breached: ClockAlertIcon,
  scheduled_send_failed: MailWarningIcon,
  broadcast_approval_requested: MailCheckIcon,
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
    mentions: t`Mentions`,
    forwards: t`Forwards`,
    problems: t`Missed and failed`,
  }
}

export function useContactName() {
  const { t } = useLingui()
  return (item: FeedItem) => item.conversation.contact.name || item.conversation.contact.email || t`a contact`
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
      case "mentioned":
        return who ? t`${who} mentioned you` : t`You were mentioned`
      case "forward_answer":
        return who ? t`${who} answered your forward` : t`Your forward was answered`
      case "mail_forwarded":
        return t`A mail filter forwarded ${contact}’s e-mail to you`
      case "sla_breached":
        return t`An SLA target was missed in ${contact}’s conversation`
      case "scheduled_send_failed":
        return t`Your scheduled message to ${contact} was not sent`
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
