import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import type { ClientInbox } from "../client/api"
import { daysFromToday } from "./helpers"

export function awayLine(inbox: ClientInbox, locale: string, t: (descriptor: MessageDescriptor) => string): string {
  const at = new Date(inbox.opens_at ?? NaN)
  if (inbox.open_now || !(at.getTime() > Date.now())) return t(msg`We're away right now`)
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(at)
  const days = daysFromToday(at)
  if (days === 0) return t(msg`We're away. Back today at ${time}`)
  if (days === 1) return t(msg`We're away. Back tomorrow at ${time}`)
  if (days <= 6) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(at)
    return t(msg`We're away. Back ${weekday} at ${time}`)
  }
  const date = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: at.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  }).format(at)
  return t(msg`We're away. Back ${date} at ${time}`)
}
