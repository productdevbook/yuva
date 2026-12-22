import { Trans, useLingui } from "@lingui/react/macro"

import { SettingsPart } from "@/components/SettingsPart"
import type { Migration } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { cn } from "@/lib/utils"

type Month = components["schemas"]["MigrationMonth"]

const SHOWN: Migration["state"][] = ["copying", "paused", "needs_attention"]

function monthKey(d: Date) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

function monthsBack(oldest: string | undefined) {
  const now = new Date()
  const start = oldest ? new Date(oldest) : now
  const keys: string[] = []
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const end = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)
  while (at.getTime() >= end && keys.length < 240) {
    keys.push(monthKey(at))
    at.setUTCMonth(at.getUTCMonth() - 1)
  }
  return keys
}

const ready = (m?: Month) => !!m && m.conversations > 0 && m.done === m.conversations && m.failed === 0

export function PeriodsReady({ m }: { m: Migration }) {
  const { t, i18n } = useLingui()
  const months = m.counts.months
  if (!months || !SHOWN.includes(m.state)) return null
  const byMonth = new Map(months.map((x) => [x.month, x]))
  const cells = monthsBack(m.options.since ?? m.estimate?.oldest_at)
  const name = (key: string, long = true) =>
    new Intl.DateTimeFormat(i18n.locale, {
      month: long ? "long" : "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${key}-01T00:00:00Z`))
  const passable = (key: string) => !byMonth.get(key)?.conversations || ready(byMonth.get(key))
  let run = 0
  while (run < cells.length && passable(cells[run])) run++
  const any = cells.slice(0, run).some((key) => ready(byMonth.get(key)))
  const since = any ? name(cells[run - 1]) : ""
  const current = cells.find((c) => !passable(c))
  const copying = current && m.state === "copying" ? name(current) : ""
  return (
    <SettingsPart title={<Trans>Periods ready</Trans>}>
      <div className="flex flex-col gap-2 text-sm">
        <ol aria-hidden className="flex flex-wrap gap-1">
          {cells.map((key) => {
            const x = byMonth.get(key)
            const full = ready(x)
            const some = !!x && !full && x.done > 0
            return (
              <li
                key={key}
                title={name(key, false)}
                className={cn(
                  "h-5 w-3 rounded-sm bg-muted",
                  full && "bg-good",
                  some &&
                    "bg-[repeating-linear-gradient(135deg,var(--color-good)_0_2px,transparent_2px_5px)] bg-good/20",
                  x && x.failed > 0 && "ring-1 ring-late ring-inset"
                )}
              />
            )
          })}
        </ol>
        <p className="sr-only">{t`Months from the newest on the left`}</p>
        {since && (
          <p className="font-medium">
            <Trans>Every conversation since {since} is in Yuva.</Trans>
          </p>
        )}
        {copying && (
          <p className="text-muted-foreground">
            <Trans>Copying {copying} now.</Trans>
          </p>
        )}
      </div>
    </SettingsPart>
  )
}
