import { Trans, useLingui } from "@lingui/react/macro"

import { Bars } from "@/components/Bars"
import { ChartBlock } from "@/components/ChartBlock"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Skeleton } from "@/components/ui/skeleton"
import { Attribution } from "@/features/analytics/Attribution"
import { useCurrentProperty } from "@/features/analytics/current"
import { useRealtime } from "@/features/analytics/queries"
import { flag, formatCompact, useAnalyticsText, valueText } from "@/features/analytics/text"
import type { AnalyticsFilterDimension } from "@/lib/api"

function Top({
  title,
  dim,
  items,
}: {
  title: string
  dim: AnalyticsFilterDimension
  items: { value: string; visitors: number }[]
}) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  if (items.length === 0) return null
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Bars
        label={title}
        rows={items.map((it) => ({
          key: it.value,
          label: `${dim === "country" ? `${flag(it.value)} ` : ""}${valueText(text, dim, it.value, i18n.locale)}`,
          value: it.visitors,
          shown: formatCompact(it.visitors, i18n.locale),
        }))}
      />
    </section>
  )
}

export function Realtime() {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const live = useRealtime(property.id)
  const r = live.data
  const fmt = new Intl.NumberFormat(i18n.locale)
  const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
  if (!r) return live.error ? <ErrorAlert error={live.error} /> : <Skeleton className="h-64 w-full" />
  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">
          <Trans>Visitors in the last 30 minutes</Trans>
        </span>
        <span className="text-4xl font-semibold tracking-tight tabular-nums">{fmt.format(r.visitors)}</span>
      </p>
      <ChartBlock
        title={text.title.perMinute}
        bars
        rows={r.minutes.map((m) => ({ at: m.at, pageviews: m.pageviews }))}
        series={[{ key: "pageviews", label: text.metric.pageviews, color: "var(--chart-1)" }]}
        name={(at) => (at ? time.format(new Date(at)) : "")}
        format={(v) => fmt.format(v)}
      />
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <Top title={text.title.pages} dim="page" items={r.pages} />
        <Top title={t`Sources`} dim="source" items={r.sources} />
        <Top title={t`Countries`} dim="country" items={r.countries} />
      </div>
      <p className="text-xs text-muted-foreground">
        <Trans>Only totals are shown. There is no list of individual visitors.</Trans>
      </p>
      <Attribution propertyId={property.id} />
    </div>
  )
}
