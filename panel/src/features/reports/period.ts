import { useLingui } from "@lingui/react/macro"

import { addDays, dayKey, daysBetween, type ReportQuery } from "@/features/reports/data"
import { useAddress } from "@/hooks/use-address"
import { useNow } from "@/hooks/use-now"
import type { ChannelKind, ConversationOrigin, ReportGranularity } from "@/lib/api"
import { useProduct } from "@/lib/products"

export const PRESETS = ["today", "7d", "30d", "month", "lastmonth", "3m", "6m", "12m", "custom"] as const
export type Preset = (typeof PRESETS)[number]
export const GRANULARITIES: ReportGranularity[] = ["day", "week", "month"]
export const CHANNELS: ChannelKind[] = ["email", "chat", "app", "api"]
const ORIGINS: ConversationOrigin[] = ["support", "outbound"]
const DEFAULT: Preset = "30d"

function parts(day: string) {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number)
  return { y, m: m - 1, d }
}

function rangeOf(preset: Preset, today: string, from: string, to: string) {
  const { y, m, d } = parts(today)
  const back = (n: number) => ({ from: dayKey(new Date(y, m - n, d + 1)), to: today })
  const first = dayKey(new Date(y, m, 1))
  switch (preset) {
    case "today":
      return { from: today, to: today }
    case "7d":
      return { from: addDays(today, -6), to: today }
    case "month":
      return { from: first, to: today }
    case "lastmonth":
      return { from: dayKey(new Date(y, m - 1, 1)), to: addDays(first, -1) }
    case "3m":
      return back(3)
    case "6m":
      return back(6)
    case "12m":
      return back(12)
    case "custom":
      return { from: from || addDays(today, -29), to: to || today }
    default:
      return { from: addDays(today, -29), to: today }
  }
}

function withinLimit(from: string, to: string) {
  const { y, m, d } = parts(from)
  return to >= from && to < dayKey(new Date(y, m + 13, d))
}

export function usePresetNames(): Record<Preset, string> {
  const { t } = useLingui()
  return {
    today: t`Today`,
    "7d": t`Last 7 days`,
    "30d": t`Last 30 days`,
    month: t`This month`,
    lastmonth: t`Last month`,
    "3m": t`Last 3 months`,
    "6m": t`Last 6 months`,
    "12m": t`Last 12 months`,
    custom: t`Custom`,
  }
}

export function useReportPeriod(fallback: Preset = DEFAULT) {
  const { params, set } = useAddress()
  const { id: product } = useProduct()
  const today = dayKey(new Date(useNow(60_000)))
  const get = (key: string) => params.get(key) ?? ""
  const preset = PRESETS.find((p) => p === get("range")) ?? fallback
  const range = rangeOf(preset, today, get("from"), get("to"))
  const days = daysBetween(range.from, range.to)
  const granularity =
    GRANULARITIES.find((g) => g === get("by")) ?? (days <= 45 ? "day" : days <= 200 ? "week" : "month")
  const query: ReportQuery = {
    ...range,
    granularity,
    product_inbox_id: product,
    channel_kind: CHANNELS.find((c) => c === get("channel")),
    label_id: get("label"),
    team_id: get("team"),
    member_id: get("member"),
    origin: ORIGINS.find((o) => o === get("origin")),
  }
  const end = addDays(range.from, -1)
  return {
    get,
    set,
    today,
    preset,
    range,
    product,
    valid: withinLimit(range.from, range.to),
    query,
    previous: { ...query, from: addDays(end, 1 - days), to: end, granularity: "month" } satisfies ReportQuery,
    setPreset: (p: Preset) => set({ range: p === fallback ? "" : p, from: "", to: "" }),
    setDates: (from: string, to: string) => set({ range: "custom", from, to }),
  }
}

export type ReportPeriod = ReturnType<typeof useReportPeriod>
