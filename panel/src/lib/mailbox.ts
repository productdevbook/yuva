import type { Inbox, MailboxAbsence } from "@/lib/api"
import { localParts } from "@/lib/zones"

export function readsMailbox(inbox: Inbox) {
  return !inbox.mailbox || inbox.mailbox.access !== undefined
}

export function writesMailbox(inbox: Inbox | undefined) {
  const access = inbox?.mailbox?.access
  return !inbox?.mailbox || access === "owner" || access === "send"
}

export function managesInbox(inbox: Inbox, canManage: boolean) {
  return inbox.mailbox ? inbox.mailbox.access === "owner" : canManage
}

export function absenceDays({ starts_at, ends_at }: MailboxAbsence, zone: string) {
  return {
    first: localParts(zone, new Date(starts_at)).date,
    last: localParts(zone, new Date(Date.parse(ends_at) - 1)).date,
  }
}

export function isRunning({ starts_at, ends_at }: MailboxAbsence, now: number) {
  return Date.parse(starts_at) <= now && now < Date.parse(ends_at)
}
