import type { AnalyticsDropCounts, AnalyticsHealthDay } from "@/lib/api"

export function dropped(d: AnalyticsDropCounts) {
  return d.bot + d.rate + d.origin + d.invalid + d.late + d.over_limit + d.buffer + d.excluded
}

type Counts = Pick<AnalyticsHealthDay, "accepted"> & { dropped: AnalyticsDropCounts }

const NO_DROPS: AnalyticsDropCounts = {
  bot: 0,
  rate: 0,
  origin: 0,
  invalid: 0,
  late: 0,
  over_limit: 0,
  buffer: 0,
  excluded: 0,
}

export function since(now: AnalyticsHealthDay[], base: AnalyticsHealthDay[]): Counts {
  const out: Counts = { accepted: 0, dropped: { ...NO_DROPS } }
  for (const d of now) {
    const b = base.find((x) => x.day === d.day)
    out.accepted += Math.max(0, d.accepted - (b?.accepted ?? 0))
    for (const k of Object.keys(NO_DROPS) as (keyof AnalyticsDropCounts)[])
      out.dropped[k] += Math.max(0, d.dropped[k] - (b?.dropped[k] ?? 0))
  }
  return out
}

export type Baseline = { at: number; days: AnalyticsHealthDay[] }

const BASELINE_FOR = 30 * 60_000

function baselineKey(id: string) {
  return `yuva.analytics.test-events.${id}`
}

export function readBaseline(id: string, now: number): Baseline | null {
  try {
    const b = JSON.parse(localStorage.getItem(baselineKey(id)) ?? "null") as Baseline | null
    if (b && typeof b.at === "number" && Array.isArray(b.days) && now - b.at < BASELINE_FOR) return b
  } catch {
    return null
  }
  return null
}

export function writeBaseline(id: string, b: Baseline) {
  try {
    localStorage.setItem(baselineKey(id), JSON.stringify(b))
  } catch {
    return
  }
}
