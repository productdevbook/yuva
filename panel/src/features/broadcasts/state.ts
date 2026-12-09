import { useLingui } from "@lingui/react/macro"

import { FINISHED, isActive } from "@/features/broadcasts/broadcastQueries"
import type { Broadcast } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export const VIEWS = ["all", "drafts", "approval", "scheduled", "sending", "sent"] as const
export type BroadcastView = (typeof VIEWS)[number]

export function inView(v: BroadcastView, b: Broadcast) {
  if (v === "sent") return FINISHED.includes(b.state)
  if (v === "sending") return isActive(b)
  if (v === "scheduled") return b.state === "scheduled"
  if (v === "drafts") return b.state === "draft"
  if (v === "approval") return b.signoff?.state === "requested"
  return true
}

export function deletable(b: Broadcast) {
  return b.state !== "scheduled" && b.state !== "active" && !isActive(b)
}

export function whenOf(b: Broadcast) {
  if (b.state === "scheduled") return b.scheduled_at
  if (FINISHED.includes(b.state)) return b.finished_at ?? b.started_at ?? b.updated_at
  if (isActive(b)) return b.started_at ?? b.scheduled_at ?? b.updated_at
  return b.updated_at
}

export function progressOf(b: Broadcast) {
  const c = b.counts
  if (b.state === "preparing") return { done: c.prepared ?? 0, total: 0 }
  const done = c.sent + c.failed + c.bounced + c.complained + c.skipped.unsubscribed + c.skipped.cancelled
  return { done: Math.min(done, c.recipients), total: c.recipients }
}

export function useStateName() {
  const { t } = useLingui()
  const text = useEnumText()
  return (b: Pick<Broadcast, "state" | "kind">) =>
    b.kind === "triggered" && b.state === "cancelled" ? t`Stopped` : text.broadcastState[b.state]
}
