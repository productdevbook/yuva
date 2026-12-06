import { useLingui } from "@lingui/react/macro"

import { useNumber } from "@/features/broadcasts/numbers"
import type { BroadcastPace } from "@/lib/api"

const MAX = 10_000_000
const KEYS = ["per_hour", "per_day", "per_month"] as const
const WINDOW = { per_hour: 3600, per_day: 86400, per_month: 2_592_000 }

export type PaceText = Record<(typeof KEYS)[number], string>

export function paceTextOf(p: BroadcastPace | undefined): PaceText {
  return {
    per_hour: p?.per_hour ? String(p.per_hour) : "",
    per_day: p?.per_day ? String(p.per_day) : "",
    per_month: p?.per_month ? String(p.per_month) : "",
  }
}

export function paceValid(s: string) {
  if (!/^\d+$/.test(s)) return false
  const n = Number(s)
  return n >= 1 && n <= MAX
}

export function paceInvalid(t: PaceText) {
  return KEYS.some((k) => t[k] !== "" && !paceValid(t[k]))
}

export function paceOf(t: PaceText): BroadcastPace {
  const out: BroadcastPace = {}
  for (const k of KEYS) if (paceValid(t[k])) out[k] = Number(t[k])
  return out
}

export function hasPace(p: BroadcastPace | undefined) {
  return !!p && KEYS.some((k) => !!p[k])
}

export function paceGap(p: BroadcastPace | undefined) {
  let gap = 0
  if (p) for (const k of KEYS) if (p[k]) gap = Math.max(gap, WINDOW[k] / p[k])
  return gap
}

export function usePaceSummary() {
  const { t } = useLingui()
  const num = useNumber()
  return (p: BroadcastPace | undefined) => {
    if (!hasPace(p)) return t`As fast as allowed`
    const parts: string[] = []
    if (p?.per_hour) {
      const n = num(p.per_hour)
      parts.push(t`At most ${n} an hour`)
    }
    if (p?.per_day) {
      const n = num(p.per_day)
      parts.push(t`${n} a day`)
    }
    if (p?.per_month) {
      const n = num(p.per_month)
      parts.push(t`${n} in 30 days`)
    }
    return parts.join(" · ")
  }
}
