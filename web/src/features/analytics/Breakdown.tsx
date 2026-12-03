import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { Segmented } from "@/components/common"
import { DataTable, type DataColumn } from "@/components/common/DataTable"
import { Attribution, CsvButton, LoadMore, QueryProblem, useCurrentProperty } from "@/features/analytics/parts"
import { downloadCsv, useAnalyticsTable, useShare } from "@/features/analytics/queries"
import { scopeOf, useView } from "@/features/analytics/state"
import {
  flag,
  formatMetric,
  hasApps,
  isPathDimension,
  num,
  OTHER,
  useAnalyticsText,
  valueText,
  type AnalyticsText,
  type NumMetric,
  type Wording,
} from "@/features/analytics/text"
import type { AnalyticsFilterDimension, AnalyticsProperty, AnalyticsQuery, AnalyticsRow } from "@/lib/api"

export type Group = "pages" | "sources" | "locations" | "devices"

export function groupDimensions(group: Group, p: AnalyticsProperty): AnalyticsFilterDimension[] {
  switch (group) {
    case "pages":
      return ["page", "entry_page", "exit_page", "hostname"]
    case "sources":
      return ["channel", "source", "referrer", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]
    case "locations":
      return p.audience === "children" ? ["country"] : ["country", "region", "city"]
    case "devices":
      if (!hasApps(p))
        return ["device", "browser", "browser_version", "os", "os_version", "screen_size", "language", "platform"]
      if (!p.platforms.includes("web")) return ["platform", "app_version", "device", "os", "os_version", "language"]
      return [
        "platform",
        "app_version",
        "device",
        "browser",
        "browser_version",
        "os",
        "os_version",
        "screen_size",
        "language",
      ]
  }
}

export function deviceCard(p: AnalyticsProperty): AnalyticsFilterDimension[] {
  if (!hasApps(p)) return ["device", "browser", "os"]
  return p.platforms.includes("web") ? ["platform", "browser", "os"] : ["platform", "app_version", "os"]
}

export function RowLabel({
  dim,
  row,
  value,
  text,
}: {
  dim: AnalyticsFilterDimension
  row: AnalyticsRow
  value: string
  text: AnalyticsText
}) {
  const { i18n } = useLingui()
  const shown = valueText(text, dim, value, i18n.locale)
  const country = dim === "country" ? value : dim === "region" || dim === "city" ? (row.country ?? "") : ""
  const place = dim === "city" && row.region ? row.region : ""
  return (
    <>
      {country && (
        <span className="me-1.5" aria-hidden>
          {flag(country)}
        </span>
      )}
      <span dir={isPathDimension(dim) && value !== OTHER && value !== "" ? "ltr" : undefined}>{shown}</span>
      {place && <span className="ms-1.5 text-faint">{place}</span>}
    </>
  )
}

function tableMetrics(dim: AnalyticsFilterDimension, wording: Wording): NumMetric[] {
  if (dim !== "page") return ["visitors", "visits", "pageviews", "bounce_rate", "visit_duration"]
  return wording === "screens"
    ? ["visitors", "pageviews", "bounce_rate"]
    : ["visitors", "pageviews", "bounce_rate", "time_on_page", "scroll_depth"]
}

export function BreakdownView({ group }: { group: Group }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view, addFilter } = useView()
  const share = useShare()
  const [params, setParams] = useSearchParams()
  const dims = groupDimensions(group, property)
  const raw = params.get("by") as AnalyticsFilterDimension | null
  const dim = raw && dims.includes(raw) ? raw : dims[0]
  const metrics = tableMetrics(dim, text.wording)
  const [order, setOrder] = useState<{ metric: NumMetric; dir: "asc" | "desc" }>({
    metric: "visitors",
    dir: "desc",
  })
  const sort = metrics.includes(order.metric) ? order : { metric: "visitors" as const, dir: "desc" as const }
  const body: AnalyticsQuery = {
    metrics,
    dimensions: [dim],
    range: view.range,
    ...scopeOf(view),
    order_by: [sort],
    limit: 100,
  }
  const table = useAnalyticsTable(property.id, body)
  const rows = table.data?.pages.flatMap((p) => p.rows) ?? []
  const titles: Record<Group, string> = {
    pages: text.title.pages,
    sources: t`Sources`,
    locations: t`Locations`,
    devices: t`Devices`,
  }
  return (
    <section className="flex flex-col gap-3" data-testid={`analytics-${group}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="-mx-1 max-w-bleed overflow-x-auto px-1 py-1">
          {dims.length > 1 && (
            <Segmented
              value={dim}
              onChange={(v) =>
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev)
                    if (v === dims[0]) next.delete("by")
                    else next.set("by", v)
                    return next
                  },
                  { replace: true }
                )
              }
              label={titles[group]}
              items={dims.map((d) => ({ value: d, label: text.dimension[d], testId: `breakdown-${d}` }))}
            />
          )}
        </div>
        <CsvButton testId="analytics-csv" run={() => downloadCsv(property.id, body, `${property.name}-${dim}`)} />
      </div>
      <QueryProblem error={table.error} />
      <DataTable
        tableTestId="analytics-table"
        label={titles[group]}
        rows={rows}
        rowKey={(r, i) => `${r.dimensions[0] ?? ""}${i}`}
        loading={table.isPending}
        empty={<Trans>Nothing counted in this range.</Trans>}
        footer={table.hasNextPage && <LoadMore table={table} />}
        columns={[
          {
            key: "dimension",
            header: text.dimension[dim],
            cell: (r) => {
              const value = r.dimensions[0] ?? ""
              return value !== OTHER && !share ? (
                <button
                  type="button"
                  className="max-w-full truncate rounded text-start outline-none hover:text-brand focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => addFilter(dim, value)}
                  title={t`Filter by this`}
                  data-testid="analytics-row"
                >
                  <RowLabel dim={dim} row={r} value={value} text={text} />
                </button>
              ) : (
                <RowLabel dim={dim} row={r} value={value} text={text} />
              )
            },
          },
          ...metrics.map((m): DataColumn<AnalyticsRow> => ({
            key: m,
            header: text.metric[m],
            title: text.metricHelp[m],
            sort: {
              active: sort.metric === m,
              desc: sort.dir === "desc",
              onSort: () => setOrder({ metric: m, dir: sort.metric === m && sort.dir === "desc" ? "asc" : "desc" }),
            },
            cell: (r) => formatMetric(m, num(r.metrics, m), i18n.locale),
          })),
        ]}
      />
      {group === "locations" && <Attribution propertyId={property.id} className="mx-1" />}
    </section>
  )
}
