import { useSearchParams } from "react-router"

import { isReason, subjectKey, type Reason } from "@/features/notifications/feedText"
import type { FeedItem, FeedState } from "@/features/notifications/queries"

export type FeedPlace = {
  state: FeedState
  show: Reason | "all"
  unread: boolean
  product: string
}

export type FeedAddress = FeedPlace & { at: (patch: Partial<FeedPlace>) => string }

const STATES: FeedState[] = ["inbox", "snoozed", "done"]

export function useFeedAddress(): FeedAddress {
  const [params] = useSearchParams()
  const shown = params.get("show")
  const state = params.get("state") as FeedState
  const here: FeedPlace = {
    state: STATES.includes(state) ? state : "inbox",
    show: isReason(shown) ? shown : "all",
    unread: params.get("unread") === "1",
    product: params.get("product") ?? "",
  }
  return {
    ...here,
    at: (patch) => {
      const next = { ...here, ...patch }
      const q = new URLSearchParams()
      if (next.state !== "inbox") q.set("state", next.state)
      if (next.show !== "all") q.set("show", next.show)
      if (next.product) q.set("product", next.product)
      if (next.unread && next.state === "inbox") q.set("unread", "1")
      const s = q.toString()
      return s ? `/notifications?${s}` : "/notifications"
    },
  }
}

export type Entry = { key: string; items: FeedItem[]; group: boolean }

export function arrange(items: FeedItem[], grouped: boolean, day: (iso: string) => string) {
  const days: { label: string; entries: Entry[] }[] = []
  for (const it of items) {
    const label = day(it.returned_at ?? it.created_at)
    if (days.at(-1)?.label !== label) days.push({ label, entries: [] })
    const entries = days.at(-1)!.entries
    const key = subjectKey(it)
    const same = grouped && it.conversation ? entries.find((e) => subjectKey(e.items[0]) === key) : undefined
    if (same) same.items.push(it)
    else entries.push({ key: it.id, items: [it], group: false })
  }
  for (const d of days) for (const e of d.entries) e.group = e.items.length > 1
  return days
}
