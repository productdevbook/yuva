import { Trans, useLingui } from "@lingui/react/macro"

import { Bars } from "@/components/Bars"
import { Change } from "@/components/Change"
import { ChartBlock } from "@/components/ChartBlock"
import { LinkButton } from "@/components/LinkButton"
import { Skeleton } from "@/components/ui/skeleton"
import { change } from "@/features/overview/data"
import type { useVisitorsOf } from "@/features/product/queries"
import { openBucket } from "@/lib/openBucket"

type Visitors = ReturnType<typeof useVisitorsOf>

export function ProductVisitors({ visitors: { property, many, days } }: { visitors: Visitors }) {
  const { t, i18n } = useLingui()
  if (!property?.first_event_at || days.error) return null
  const number = new Intl.NumberFormat(i18n.locale)
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric", timeZone: "UTC" })
  const now = days.data?.totals.visitors ?? 0
  const before = days.data?.comparison?.totals.visitors
  const all = (days.data?.rows ?? []).map((r) => ({ at: r.dimensions[0] ?? "", visitors: r.metrics.visitors ?? 0 }))
  const { kept, partial } = openBucket(
    all.map((r) => r.at),
    "day",
    days.data?.meta.timezone
  )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">
          {many ? <Trans>Visitors of {property.name}, last 7 days</Trans> : <Trans>Visitors, last 7 days</Trans>}
        </span>
        {days.isPending ? (
          <Skeleton className="h-10 w-28" />
        ) : (
          <span className="flex items-baseline gap-3">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">{number.format(now)}</span>
            <Change
              value={Math.round((change(now, before) ?? 0) * 100) / 100}
              title={partial ? t`Includes today so far; the days it is compared with are whole` : undefined}
            />
          </span>
        )}
      </div>
      <ChartBlock
        title={t`Visitors a day`}
        loading={days.isPending}
        rows={all.slice(0, kept)}
        partial={partial}
        series={[{ key: "visitors", label: t`Visitors`, color: "var(--chart-1)" }]}
        name={(at) => (at ? day.format(new Date(`${at.slice(0, 10)}T00:00:00Z`)) : "")}
        format={(v) => number.format(v)}
      />
    </div>
  )
}

export function ProductSources({ visitors: { property, sources } }: { visitors: Visitors }) {
  const { t, i18n } = useLingui()
  const total = sources.data?.totals.visitors ?? 0
  const rows = (sources.data?.rows ?? []).filter((r) => r.dimensions[0] !== "(other)")
  if (!property || total === 0 || rows.length === 0) return null
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">
          <Trans>Where they come from</Trans>
        </h2>
        <LinkButton variant="ghost" size="sm" to={`/analytics/${property.id}/sources?period=7d`}>
          <Trans>All</Trans>
        </LinkButton>
      </div>
      <Bars
        label={t`Where they come from`}
        rows={rows.map((r) => ({
          key: r.dimensions[0] ?? "",
          label: r.dimensions[0] || t`Direct`,
          value: r.metrics.visitors ?? 0,
          shown: percent.format((r.metrics.visitors ?? 0) / total),
        }))}
      />
    </section>
  )
}
