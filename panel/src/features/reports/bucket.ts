import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import type { ReportGranularity } from "@/lib/api"

export function useBucketNames(grain: ReportGranularity | "hour", utc = grain !== "hour") {
  const { i18n } = useLingui()
  const zone = utc ? "UTC" : undefined
  const short = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: zone,
    ...(grain === "hour"
      ? { hour: "2-digit", minute: "2-digit" }
      : grain === "day"
        ? { day: "numeric", weekday: "short" }
        : grain === "week"
          ? { day: "numeric", month: "short" }
          : { month: "short", year: "2-digit" }),
  })
  const long = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: zone,
    ...(grain === "hour"
      ? { hour: "2-digit", minute: "2-digit" }
      : grain === "month"
        ? { month: "long", year: "numeric" }
        : { weekday: grain === "day" ? "long" : undefined, day: "numeric", month: "long" }),
  })
  const at = (s: string) => new Date(grain === "hour" || s.includes("T") ? s : `${s.slice(0, 10)}T00:00:00Z`)
  const shown = (format: Intl.DateTimeFormat, s: string) => {
    const d = at(s)
    return Number.isNaN(d.getTime()) ? s : format.format(d)
  }
  return { label: (s: string) => shown(short, s), title: (s: string) => shown(long, s) }
}

export function beforeIn(days: number, shown: string) {
  return plural(days, { one: `${shown} the day before`, other: `${shown} in the previous # days` })
}
