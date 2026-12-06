export type Grain = "hour" | "day" | "week" | "month"

function clock(now: number, zone?: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value])
  )
  return { date: `${p.year}-${p.month}-${p.day}`, hour: `${p.year}-${p.month}-${p.day}T${p.hour}:00` }
}

function weekEnd(start: string) {
  return new Date(Date.parse(`${start.slice(0, 10)}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
}

export function openBucket(ats: string[], grain: Grain, zone?: string, now = Date.now()) {
  const at = clock(now, zone)
  const key = grain === "hour" ? at.hour : at.date
  const kept = ats.filter((a) => (grain === "hour" ? a : a.slice(0, 10)) <= key)
  const last = kept.at(-1)
  const open =
    last === undefined
      ? false
      : grain === "hour"
        ? last === at.hour
        : grain === "day"
          ? last.slice(0, 10) === at.date
          : grain === "week"
            ? weekEnd(last) > at.date
            : last.slice(0, 7) === at.date.slice(0, 7)
  return { kept: kept.length, partial: open ? last : undefined }
}
