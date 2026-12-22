import { useLingui } from "@lingui/react/macro"

import type { Inbox, NotificationChannels, NotificationEvents } from "@/lib/api"

export type EventName = keyof NotificationEvents
export type Choice = "inherit" | "both" | "push" | "email" | "none"

export const EVENTS: EventName[] = [
  "new_live_conversation",
  "new_async_conversation",
  "message_in_my_conversation",
  "message_in_unassigned_conversation",
  "assigned_to_me",
  "assigned_to_my_team",
  "mentioned",
  "sla_warning",
  "sla_breached",
  "forward_answer",
  "scheduled_send_failed",
  "mail_forwarded",
  "snooze_returned",
  "followed_activity",
  "reply_failed",
  "rated_bad",
]

export const DELAYS = [5, 15, 30, 60, 120, 240, 1440]

export function useEventText(): Record<EventName, { label: string; hint: string }> {
  const { t } = useLingui()
  return {
    new_live_conversation: {
      label: t`New conversation in a live inbox`,
      hint: t`The first message of a conversation in an inbox that shows who is available.`,
    },
    new_async_conversation: {
      label: t`New conversation in an async inbox`,
      hint: t`The first message of a conversation in an inbox that shows a reply time.`,
    },
    message_in_my_conversation: {
      label: t`New message in a conversation assigned to me`,
      hint: t`A later message from the contact.`,
    },
    message_in_unassigned_conversation: {
      label: t`New message in an unassigned conversation`,
      hint: t`A later message from the contact while nobody is assigned.`,
    },
    assigned_to_me: { label: t`A conversation is assigned to me`, hint: t`When someone else assigns it to you.` },
    assigned_to_my_team: {
      label: t`A conversation is assigned to my team`,
      hint: t`When it is given to a team I am in and nobody is assigned.`,
    },
    mentioned: { label: t`Someone mentions me in a note`, hint: t`When a teammate adds you to a note with @.` },
    sla_warning: {
      label: t`An SLA target is due soon`,
      hint: t`For conversations assigned to me, or to my team when nobody is assigned.`,
    },
    sla_breached: {
      label: t`An SLA target was breached`,
      hint: t`For conversations assigned to me, or to my team when nobody is assigned.`,
    },
    forward_answer: {
      label: t`Someone answers a forward`,
      hint: t`For forwards I sent, and for conversations assigned to me.`,
    },
    scheduled_send_failed: {
      label: t`A scheduled mail could not be sent`,
      hint: t`When a message you scheduled stays a draft because it was refused.`,
    },
    mail_forwarded: {
      label: t`A mail filter notifies me`,
      hint: t`When a filter of a mail inbox names you for a mail that arrived.`,
    },
    snooze_returned: {
      label: t`A snoozed conversation comes back`,
      hint: t`When the snooze of a conversation assigned to me ends, or of one I snoozed while nobody is assigned.`,
    },
    followed_activity: {
      label: t`Activity in a conversation I follow`,
      hint: t`A message from the contact, or a reply or note from someone else.`,
    },
    reply_failed: {
      label: t`A reply could not be delivered`,
      hint: t`When a message I sent fails or bounces, or one in a conversation I am responsible for.`,
    },
    rated_bad: {
      label: t`A conversation is rated bad`,
      hint: t`For conversations assigned to me, or where I replied last and nobody is assigned.`,
    },
  }
}

export function usePlainChoiceText(): Record<Exclude<Choice, "inherit">, string> {
  const { t } = useLingui()
  return { both: t`Push and e-mail`, push: t`Push only`, email: t`E-mail only`, none: t`Nothing` }
}

export function toChoice(c: NotificationChannels | undefined): Choice {
  if (!c) return "inherit"
  if (c.push && c.email) return "both"
  if (c.push) return "push"
  if (c.email) return "email"
  return "none"
}

export function fromChoice(c: Choice): NotificationChannels | undefined {
  if (c === "inherit") return undefined
  return { push: c === "both" || c === "push", email: c === "both" || c === "email" }
}

export function inboxEvents(inbox: Inbox): EventName[] {
  return EVENTS.filter((e) => e !== (inbox.mode === "live" ? "new_async_conversation" : "new_live_conversation"))
}

export function sameEvents(a: NotificationEvents, b: NotificationEvents) {
  return EVENTS.every((e) => a[e].push === b[e].push && a[e].email === b[e].email)
}
