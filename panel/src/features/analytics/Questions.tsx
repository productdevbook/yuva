import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { DataTable, type Column } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { CsvButton } from "@/features/analytics/CsvButton"
import { useCurrentProperty } from "@/features/analytics/current"
import { InsightList } from "@/features/analytics/Insights"
import { SUPPORT_FILTERS } from "@/features/analytics/insightText"
import { downloadCsv, useAnalyticsTable, useUpdateProperty } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { FilterLabel } from "@/features/analytics/RowLabel"
import { useView } from "@/features/analytics/state"
import { formatMetric, lowerIsBetter, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { change } from "@/features/overview/data"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import {
  ApiError,
  type AnalyticsMetrics,
  type AnalyticsProperty,
  type AnalyticsQuery,
  type AnalyticsRow,
} from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

type Place = "page" | "hostname"

const PLACES: Place[] = ["page", "hostname"]

const TILES: NumMetric[] = ["conversations", "support_rate", "feedback", "helpful_rate", "discussions"]

const COLUMNS: NumMetric[] = [
  "conversations",
  "support_rate",
  "pageviews",
  "feedback",
  "ratings_up",
  "helpful_rate",
  "discussions",
]

const LOW_VIEWS = 100

function NoInbox({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const inboxes = useInboxes().data ?? []
  const update = useUpdateProperty(p.id)
  const [inbox, setInbox] = useState("")
  return (
    <EmptyPage
      title={<Trans>Link an inbox to see support per page</Trans>}
      text={
        canManage ? (
          <Trans>
            Conversations, feedback, ratings and discussions of the linked inbox show here next to each page’s views.
            They are counted per page and day; no visitor is ever matched to a contact.
          </Trans>
        ) : (
          <Trans>An owner or admin can link one in the property’s settings.</Trans>
        )
      }
      action={
        canManage &&
        inboxes.length > 0 && (
          <form
            className="flex w-full flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              update.mutate({ inbox_id: inbox })
            }}
          >
            <PickSelect
              label={t`Inbox`}
              value={inbox}
              placeholder={t`Choose an inbox`}
              options={inboxes.map((i) => [i.id, i.name])}
              onChange={setInbox}
            />
            <ErrorAlert error={update.error} />
            <Button type="submit" disabled={!inbox || update.isPending}>
              <Trans>Link inbox</Trans>
            </Button>
            <p className="text-xs text-muted-foreground">
              <Trans>Agents of the inbox can then see this property’s numbers too.</Trans>
            </p>
          </form>
        )
      }
    />
  )
}

function Report({ p }: { p: AnalyticsProperty }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const { view } = useView()
  const { params, set } = useAddress()
  const dim = PLACES.find((d) => d === params.get("by")) ?? "page"
  const [order, setOrder] = useState<{ metric: NumMetric; dir: "asc" | "desc" } | null>(null)
  const filters = view.filters.filter((f) => SUPPORT_FILTERS.includes(f.dimension))
  const body: AnalyticsQuery = {
    dataset: "support",
    metrics: [...COLUMNS, "ratings_down"],
    dimensions: [dim],
    range: view.range,
    filters,
    compare: view.compare,
    order_by: order ? [order] : undefined,
    insights: true,
    limit: 100,
  }
  const table = useAnalyticsTable(p.id, body)
  if (table.error instanceof ApiError && table.error.code === "no_linked_inbox") return <NoInbox p={p} />
  const first = table.data?.pages[0]
  const before = first?.comparison?.totals
  const value = (m: NumMetric, o?: AnalyticsMetrics) => (m === "support_rate" && !o?.pageviews ? undefined : num(o, m))
  const cell = (m: NumMetric, r: AnalyticsRow) => {
    const up = formatMetric(m, value(m, r.metrics), i18n.locale)
    if (m === "ratings_up")
      return `${up} / ${formatMetric("ratings_down", num(r.metrics, "ratings_down"), i18n.locale)}`
    const low = m === "support_rate" && dim === "page" && (num(r.metrics, "pageviews") ?? 0) < LOW_VIEWS
    return low ? (
      <span className="text-muted-foreground" title={t`Fewer than 100 views`}>
        {up}
      </span>
    ) : (
      up
    )
  }
  const sortOf = (m: NumMetric) => {
    const active = order?.metric === m
    return {
      active,
      desc: order?.dir === "desc",
      onSort: () => setOrder(active && order.dir === "asc" ? null : { metric: m, dir: active ? "asc" : "desc" }),
    }
  }
  return (
    <div className="flex flex-col gap-6">
      {filters.length < view.filters.length && (
        <p className="text-sm text-muted-foreground">
          <Trans>Support numbers can only be filtered by page and host. The other filters are left out here.</Trans>
        </p>
      )}
      <Stats
        loading={table.isPending}
        stats={TILES.map((m) => ({
          key: m,
          label: text.metric[m],
          help: text.metricHelp[m],
          value: formatMetric(m, value(m, first?.totals), i18n.locale),
          change: view.compare && change(value(m, first?.totals), value(m, before)),
          goodDown: lowerIsBetter(m),
        }))}
      />
      <InsightList items={first?.insights ?? []} />
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Choices
            size="sm"
            label={t`Questions`}
            value={dim}
            options={PLACES.map((d) => [d, text.dimension[d]] as const)}
            onChange={(d) => set({ by: d === "page" ? "" : d })}
          />
          <CsvButton run={() => downloadCsv(p.id, body, `${p.name}-support-${dim}`)} />
        </div>
        <QueryProblem error={table.error} />
        {!table.error && (
          <DataTable
            label={t`Questions`}
            rows={table.data?.pages.flatMap((x) => x.rows) ?? []}
            rowKey={(r, i) => `${r.dimensions[0] ?? ""}${i}`}
            loading={table.isPending}
            empty={<Trans>No conversations, feedback, ratings or discussions from these pages in this range.</Trans>}
            columns={[
              {
                key: "dimension",
                head: text.dimension[dim],
                text: true,
                cell: (r) => <FilterLabel dim={dim} row={r} />,
              },
              ...COLUMNS.map((m, i): Column<AnalyticsRow> => ({
                key: m,
                head: m === "ratings_up" ? t`Ratings` : text.metric[m],
                help: m === "ratings_up" ? t`Helpful and not helpful` : text.metricHelp[m],
                from: i > 2 ? "lg" : i > 0 ? "md" : undefined,
                sort: m === "ratings_up" ? undefined : sortOf(m),
                cell: (r) => cell(m, r),
              })),
            ]}
          />
        )}
        <MoreButton query={table} />
        <p className="text-xs text-muted-foreground">
          <Trans>
            Ranked by conversations per 1,000 views; pages with fewer than 100 views come after the others. Counted per
            page and day, never per visitor or contact.
          </Trans>
        </p>
      </section>
    </div>
  )
}

export function Questions() {
  const property = useCurrentProperty()
  return property.inbox_id ? <Report p={property} /> : <NoInbox p={property} />
}
