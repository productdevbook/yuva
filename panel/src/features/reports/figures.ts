import type { ReportValues } from "@/lib/api"

export function slaCounts(v: ReportValues | undefined) {
  if (!v?.sla) return { met: 0, breached: 0 }
  const { first_reply: a, next_reply: b, resolution: c } = v.sla
  return { met: a.met + b.met + c.met, breached: a.breached + b.breached + c.breached }
}

export function slaShare(v: ReportValues | undefined) {
  const { met, breached } = slaCounts(v)
  return met + breached > 0 ? met / (met + breached) : undefined
}

export function ratingShare(v: ReportValues | undefined) {
  const { good, bad } = v?.ratings ?? { good: 0, bad: 0 }
  return good + bad > 0 ? good / (good + bad) : undefined
}

export function hasActivity(v: ReportValues | undefined) {
  if (!v) return false
  const counts = [v.opened, v.closed, v.reopened, v.replies, v.first_replies, v.resolutions]
  return counts.some(Boolean) || ratingShare(v) !== undefined || slaShare(v) !== undefined
}

export function moved(now: number | undefined, before: number | undefined, points = false) {
  if (now === undefined || before === undefined) return undefined
  if (points) return now - before
  return before > 0 ? now / before - 1 : undefined
}
