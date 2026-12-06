import { useLingui } from "@lingui/react/macro"

import { useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsShareView } from "@/lib/api"

export const SHARE_VIEWS: AnalyticsShareView[] = [
  "overview",
  "realtime",
  "pages",
  "sources",
  "locations",
  "devices",
  "events",
  "goals",
]

export function useShareViewNames(): Record<AnalyticsShareView, string> {
  const { t } = useLingui()
  const text = useAnalyticsText()
  return {
    overview: t`Overview`,
    realtime: t`Realtime`,
    pages: text.title.pages,
    sources: t`Sources`,
    locations: t`Locations`,
    devices: t`Devices`,
    events: t`Events`,
    goals: t`Goals`,
  }
}

function zoneParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0"
  return { y: get("year"), m: get("month"), d: get("day"), h: +get("hour"), min: +get("minute"), s: +get("second") }
}

export function dayIn(ms: number, tz: string) {
  const p = zoneParts(ms, tz)
  return `${p.y}-${p.m}-${p.d}`
}

function offsetAt(ms: number, tz: string) {
  const p = zoneParts(ms, tz)
  return Date.UTC(+p.y, +p.m - 1, +p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000
}

export function endOfDayIn(day: string, tz: string) {
  const wall = Date.parse(`${day}T23:59:59Z`)
  const first = wall - offsetAt(wall, tz)
  return new Date(wall - offsetAt(first, tz)).toISOString()
}

export function formatInZone(iso: string, locale: string, tz: string) {
  const at = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(
    new Date(iso)
  )
  return `${at} (${tz})`
}
