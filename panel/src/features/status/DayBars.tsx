import { useLingui } from "@lingui/react/macro"

import { useStatusText } from "@/features/status/text"
import type { StatusComponentStateValue } from "@/lib/api"
import { formatDate } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { cn } from "@/lib/utils"

type Day = components["schemas"]["PublicStatusDay"]

const TONE: Record<StatusComponentStateValue, string> = {
  operational: "bg-good/70",
  degraded: "bg-warn",
  partial_outage: "bg-warn",
  major_outage: "bg-late",
  maintenance: "bg-muted-foreground/60",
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
    <span role="img" aria-label={label} className="flex h-6 w-full max-w-56 justify-end gap-0.5 overflow-hidden">
      {Array.from({ length }, (_, i) => shift(last, i - length + 1)).map((date) => {
        const day = known.get(date)
        const said = day?.uptime === undefined ? day && text.component[day.state] : percent(day.uptime)
        return (
          <span
            key={date}
            title={[formatDate(date, i18n.locale), said].filter(Boolean).join(" · ")}
            className={cn(
              "w-1.5 shrink-0 rounded-[2px]",
              day?.uptime === undefined ? "bg-muted-foreground/15" : TONE[day.state]
            )}
          />
        )
      })}
    </span>
  )
}
