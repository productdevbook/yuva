import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { DataTable } from "@/components/DataTable"
import { PickSelect } from "@/components/PickSelect"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Attribution } from "@/features/analytics/Attribution"
import { CsvButton } from "@/features/analytics/CsvButton"
import { useCurrentProperty } from "@/features/analytics/current"
import { groupDimensions, tableMetrics, type Group } from "@/features/analytics/dimensions"
import { downloadCsv, useAnalyticsTable } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { FilterLabel } from "@/features/analytics/RowLabel"
import { scopeOf, useView, useViewSearch } from "@/features/analytics/state"
import { formatMetric, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { useViewNames, viewLink } from "@/features/analytics/views"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import type { AnalyticsFilterDimension, AnalyticsQuery } from "@/lib/api"

const GROUPS: Group[] = ["pages", "sources", "locations", "devices"]

function AllBreakdowns({ group, dim }: { group: Group; dim: AnalyticsFilterDimension }) {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const names = useViewNames()
  const property = useCurrentProperty()
  const { navigate } = useRouter()
  const search = useViewSearch(true)
  const parts = GROUPS.map((g) => ({ group: g, dims: groupDimensions(g, property) }))
  const items = parts.flatMap((p) => p.dims.map((d) => ({ value: `${p.group}:${d}`, label: text.dimension[d] })))
  return (
    <Select
      items={items}
      value={`${group}:${dim}`}
      onValueChange={(v) => {
        const [g, d] = String(v).split(":") as [Group, AnalyticsFilterDimension]
        const keep = new URLSearchParams(search)
        if (d !== groupDimensions(g, property)[0]) keep.set("by", d)
        const query = keep.toString()
        void navigate(viewLink(property.id, g, query ? `?${query}` : ""))
      }}
    >
      <SelectTrigger aria-label={t`Breakdown`} className="w-52 min-w-0">
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        {parts.map((p) => (
          <SelectGroup key={p.group}>
            <SelectLabel>{names[p.group]}</SelectLabel>
            {p.dims.map((d) => (
              <SelectItem key={d} value={`${p.group}:${d}`}>
                {text.dimension[d]}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

export function Breakdown({ group, all }: { group: Group; all?: boolean }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view } = useView()
  const { params, set } = useAddress()
  const dims = groupDimensions(group, property)
  const dim = dims.find((d) => d === params.get("by")) ?? dims[0]
  const metrics = tableMetrics(dim, text.wording)
  const [order, setOrder] = useState<{ metric: NumMetric; dir: "asc" | "desc" }>({ metric: "visitors", dir: "desc" })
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
  const pick = (d: AnalyticsFilterDimension) => set({ by: d === dims[0] ? "" : d })
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {all && (
          <>
            <h2 className="font-medium">
              <Trans>Breakdown</Trans>
            </h2>
            <AllBreakdowns group={group} dim={dim} />
          </>
        )}
        {!all &&
          (dims.length > 4 ? (
            <div className="w-48">
              <PickSelect
                label={t`Breakdown`}
                value={dim}
                options={dims.map((d) => [d, text.dimension[d]])}
                onChange={(d) => pick(d as AnalyticsFilterDimension)}
              />
            </div>
          ) : (
            dims.length > 1 && (
              <Choices
                size="sm"
                label={t`Breakdown`}
                value={dim}
                options={dims.map((d) => [d, text.dimension[d]] as const)}
                onChange={pick}
              />
            )
          ))}
        <span className="ms-auto">
          <CsvButton run={() => downloadCsv(property.id, body, `${property.name}-${dim}`)} />
        </span>
      </div>
      <QueryProblem error={table.error} />
      {!table.error && (
        <DataTable
          label={text.dimension[dim]}
          rows={table.data?.pages.flatMap((p) => p.rows) ?? []}
          rowKey={(r, i) => `${r.dimensions[0] ?? ""}${i}`}
          loading={table.isPending}
          empty={<Trans>Nothing counted in this range.</Trans>}
          columns={[
            { key: "dimension", head: text.dimension[dim], text: true, cell: (r) => <FilterLabel dim={dim} row={r} /> },
            ...metrics.map((m, i) => ({
              key: m,
              head: text.metric[m],
              help: text.metricHelp[m],
              from: i > 2 ? ("lg" as const) : i > 0 ? ("md" as const) : undefined,
              sort: {
                active: sort.metric === m,
                desc: sort.dir === "desc",
                onSort: () => setOrder({ metric: m, dir: sort.metric === m && sort.dir === "desc" ? "asc" : "desc" }),
              },
              cell: (r: { metrics: Parameters<typeof num>[0] }) => formatMetric(m, num(r.metrics, m), i18n.locale),
            })),
          ]}
        />
      )}
      <MoreButton query={table} />
      {group === "locations" && <Attribution propertyId={property.id} />}
    </section>
  )
}
