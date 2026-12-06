import { useLingui } from "@lingui/react/macro"

import { useStatusText } from "@/features/status/text"
import type { StatusComponentStateValue } from "@/lib/api"
import { formatDate } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { cn } from "@/lib/utils"

type Day = components["schemas"]["PublicStatusDay"]

const TONE: Record<StatusComponentStateValue, string> = {
  operational: "h-1/2 bg-good/50",
  degraded: "h-3/4 bg-warn",
  partial_outage: "h-3/4 bg-warn",
  major_outage: "h-full bg-late",
  maintenance: "h-3/4 bg-muted-foreground/60",
}

export function usePercent() {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 2 })
  return (v: number) => fmt.format(v / 100)
}

function shift(date: string, by: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

export function DayBars({ days, count, label }: { days: Day[]; count: number; label: string }) {
  const { i18n } = useLingui()
  const text = useStatusText()
  const percent = usePercent()
  const last = days.at(-1)?.date
  if (!last) return null
  const known = new Map(days.map((d) => [d.date, d]))
  const length = Math.max(count, days.length)
  return (
    <span role="img" aria-label={label} className="flex h-6 items-end gap-px">
      {Array.from({ length }, (_, i) => shift(last, i - length + 1)).map((date) => {
        const day = known.get(date)
        const said = day?.uptime === undefined ? day && text.component[day.state] : percent(day.uptime)
        return (
          <span
            key={date}
            title={[formatDate(date, i18n.locale), said].filter(Boolean).join(" · ")}
            className={cn(
              "min-w-px flex-1 rounded-full",
              day?.uptime === undefined ? "h-1/2 bg-muted" : TONE[day.state]
            )}
          />
        )
      })}
    </span>
  )
}
