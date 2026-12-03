import { useSyncExternalStore } from "react"

import type { ConversationListItem, SlaPolicy } from "@/lib/api"
import { slaState } from "@/lib/sla"

type HandledKind = "mine" | "assign" | "snooze" | "close" | "spam"

export type Handled = {
  kind: HandledKind
  who?: string
  team?: boolean
  when?: string
  row: ConversationListItem
  undo: () => Promise<void>
}

type State = {
  handled: ReadonlyMap<string, Handled>
  done: ReadonlyMap<string, Handled>
  batch: { ids: string[]; text: string } | null
  last: string[]
}

let state: State = { handled: new Map(), done: new Map(), batch: null, last: [] }
const listeners = new Set<() => void>()

function set(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

export function useTriageState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state
  )
}

export function markHandled(items: [string, Handled][], batch: State["batch"]) {
  const handled = new Map(state.handled)
  for (const [id, h] of items) handled.set(id, h)
  set({ handled, batch })
}

export function settleHandled() {
  if (state.handled.size === 0) return []
  const done = new Map(state.done)
  const moved = [...state.handled.keys()]
  for (const [id, h] of state.handled) done.set(id, h)
  set({ done, handled: new Map(), batch: null, last: moved })
  return moved
}

export function forget(ids: string[]) {
  const handled = new Map(state.handled)
  const done = new Map(state.done)
  for (const id of ids) {
    handled.delete(id)
    done.delete(id)
  }
  set({ handled, done, batch: null, last: state.last.filter((id) => !ids.includes(id)) })
}

export function toneOf(kind: HandledKind) {
  return ({ mine: "ok", assign: "info", snooze: "quiet", close: "quiet", spam: "bad" } as const)[kind]
}

export function waitingSince(c: ConversationListItem) {
  return c.last_message?.author_type === "contact" ? c.last_message.created_at : c.created_at
}

type SlaView = { breached: boolean; minutes: number } | null

export function slaView(c: ConversationListItem, policies: SlaPolicy[] | undefined, now: number): SlaView {
  const sla = c.sla
  if (!sla?.due_at) return null
  const st = slaState(
    sla,
    policies?.find((p) => p.id === sla.policy_id),
    now
  )
  if (st !== "on_track" && st !== "due_soon" && st !== "breached") return null
  const minutes = Math.max(0, Math.round(Math.abs(Date.parse(sla.due_at) - now) / 60_000))
  return { breached: st === "breached", minutes }
}

export function triageOrder(policies: SlaPolicy[] | undefined, now: number) {
  const bucket = (c: ConversationListItem) => {
    const v = slaView(c, policies, now)
    return v ? (v.breached ? 0 : 1) : 2
  }
  const weight = (c: ConversationListItem) =>
    (c.channel_kind === "chat" || c.channel_kind === "app" ? 2 : 0) +
    (c.priority === "urgent" || c.priority === "high" ? 1 : 0)
  return (a: ConversationListItem, b: ConversationListItem) => {
    const ba = bucket(a)
    const bb = bucket(b)
    if (ba !== bb) return ba - bb
    if (ba < 2) return Date.parse(a.sla!.due_at!) - Date.parse(b.sla!.due_at!)
    if (weight(a) !== weight(b)) return weight(b) - weight(a)
    return Date.parse(waitingSince(a)) - Date.parse(waitingSince(b))
  }
}

export function timeZoneCity(zone: string) {
  const last = zone.split("/").pop() ?? zone
  return last.replace(/_/g, " ")
}
