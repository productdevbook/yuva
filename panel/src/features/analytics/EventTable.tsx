import { Trans, useLingui } from "@lingui/react/macro"

import { DataTable } from "@/components/DataTable"
import { CsvButton } from "@/features/analytics/CsvButton"
import { useCurrentProperty } from "@/features/analytics/current"
import { downloadCsv, useAnalyticsTable } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { RevenueAmounts } from "@/features/analytics/Revenue"
import { formatMetric, num, OTHER, useAnalyticsText, valueText } from "@/features/analytics/text"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { AnalyticsFilter, AnalyticsQuery } from "@/lib/api"
import { useView } from "@/features/analytics/state"

export function EventTable({
  title,
  filters,
  prop,
  onPick,
  pickTitle,
  csvName,
}: {
  title: string
  filters: AnalyticsFilter[]
  prop?: string
  onPick?: (value: string) => void
  pickTitle?: string
  csvName: string
}) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view } = useView()
  const dim = prop ? "prop" : "event"
  const body: AnalyticsQuery = {
    metrics: ["visitors", "events", "revenue"],
    dimensions: [dim],
    prop,
    range: view.range,
    filters,
    order_by: [{ metric: "events", dir: "desc" }],
    limit: 100,
  }
  const table = useAnalyticsTable(property.id, body)
  const rows = table.data?.pages.flatMap((p) => p.rows) ?? []
  const paid = rows.some((r) => r.metrics.revenue?.length)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold" dir="auto">
          {title}
        </h2>
        <CsvButton run={() => downloadCsv(property.id, body, csvName)} />
      </div>
      <QueryProblem error={table.error} />
      {!table.error && (
        <DataTable
          label={title}
          rows={rows}
          rowKey={(r, i) => `${r.dimensions[0] ?? ""}${i}`}
          loading={table.isPending}
          empty={<Trans>Nothing counted in this range.</Trans>}
          columns={[
            {
              key: "name",
              head: prop ?? text.dimension.event,
              text: true,
              cell: (r) => {
                const value = r.dimensions[0] ?? ""
                const shown = valueText(text, dim, value, i18n.locale)
                return onPick && value !== OTHER ? (
                  <button
                    type="button"
                    title={pickTitle}
                    className="max-w-full truncate rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onPick(value)}
                  >
                    {shown}
                  </button>
                ) : (
                  shown
                )
              },
            },
            {
              key: "events",
              head: text.metric.events,
              help: text.metricHelp.events,
              cell: (r) => formatMetric("events", num(r.metrics, "events"), i18n.locale),
            },
            {
              key: "visitors",
              head: text.metric.visitors,
              help: text.metricHelp.visitors,
              from: "sm",
              cell: (r) => formatMetric("visitors", num(r.metrics, "visitors"), i18n.locale),
            },
            ...(paid
              ? [
                  {
                    key: "revenue",
                    head: text.metric.revenue,
                    help: text.metricHelp.revenue,
                    cell: (r: (typeof rows)[number]) => <RevenueAmounts revenue={r.metrics.revenue} />,
                  },
                ]
              : []),
          ]}
        />
      )}
      <MoreButton query={table} />
    </section>
  )
}
