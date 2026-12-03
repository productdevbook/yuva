import { Trans, useLingui } from "@lingui/react/macro"
import { MousePointerClickIcon } from "lucide-react"
import { useState } from "react"
import { Link, useSearchParams } from "react-router"

import { Notice, Segmented, Stat, StatCard } from "@/components/common"
import { DataTable } from "@/components/common/DataTable"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { CsvButton, LoadMore, QueryProblem, useCurrentProperty } from "@/features/analytics/parts"
import { downloadCsv, useAnalytics, useAnalyticsTable, useShare } from "@/features/analytics/queries"
import { useView } from "@/features/analytics/state"
import { formatMetric, formatMoney, num, OTHER, useAnalyticsText, valueText } from "@/features/analytics/text"
import type { AnalyticsDimension, AnalyticsFilter, AnalyticsQuery, AnalyticsRevenue, AnalyticsRow } from "@/lib/api"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { DetailTitle } from "@/components/common/DetailLayout"

const BUILT_IN_URL = ["outbound_click", "file_download"]

function EventTable({
  body,
  dim,
  head,
  onPick,
  pickTitle,
  csvName,
  testId,
}: {
  body: AnalyticsQuery
  dim: AnalyticsDimension
  head: React.ReactNode
  onPick?: (value: string) => void
  pickTitle?: string
  csvName: string
  testId: string
}) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const table = useAnalyticsTable(property.id, body)
  const rows = table.data?.pages.flatMap((p) => p.rows) ?? []
  const label = (r: AnalyticsRow) => {
    const v = r.dimensions[0] ?? ""
    const shown = valueText(text, dim, v, i18n.locale)
    return (
      <>
        <span dir="auto">{shown}</span>
        {dim === "event" && shown !== v && (
          <span className="ms-2 font-mono text-caption text-faint" dir="ltr">
            {v}
          </span>
        )}
      </>
    )
  }
  return (
    <>
      <div className="flex justify-end">
        <CsvButton testId="analytics-csv" run={() => downloadCsv(property.id, body, csvName)} />
      </div>
      <QueryProblem error={table.error} />
      <DataTable
        tableTestId={testId}
        rows={rows}
        rowKey={(r, i) => `${r.dimensions[0] ?? ""}${i}`}
        loading={table.isPending}
        empty={<Trans>Nothing counted in this range.</Trans>}
        footer={table.hasNextPage && <LoadMore table={table} />}
        columns={[
          {
            key: "name",
            header: head,
            cell: (r) => {
              const v = r.dimensions[0] ?? ""
              return onPick && v !== OTHER ? (
                <button
                  type="button"
                  className="max-w-full truncate rounded text-start outline-none hover:text-brand focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onPick(v)}
                  title={pickTitle}
                  data-testid="analytics-row"
                >
                  {label(r)}
                </button>
              ) : (
                label(r)
              )
            },
          },
          {
            key: "events",
            header: text.metric.events,
            title: text.metricHelp.events,
            width: 96,
            cell: (r) => formatMetric("events", num(r.metrics, "events"), i18n.locale),
          },
          {
            key: "visitors",
            header: text.metric.visitors,
            title: text.metricHelp.visitors,
            cell: (r) => formatMetric("visitors", num(r.metrics, "visitors"), i18n.locale),
          },
          {
            key: "revenue",
            header: text.metric.revenue,
            title: text.metricHelp.revenue,
            width: 160,
            cellClassName: (r) => (r.metrics.revenue?.length ? undefined : "text-muted-foreground"),
            cell: (r) => <RevenueAmounts revenue={r.metrics.revenue} />,
          },
        ]}
      />
    </>
  )
}

export function RevenueAmounts({ revenue }: { revenue?: AnalyticsRevenue[] }) {
  const { i18n } = useLingui()
  if (!revenue?.length) return "–"
  return revenue.map((r) => (
    <span key={r.currency} className="block whitespace-nowrap">
      {formatMoney(r.total, r.currency, r.digits, i18n.locale)}
    </span>
  ))
}

export function RevenueTiles({ revenue }: { revenue?: AnalyticsRevenue[] }) {
  const { i18n } = useLingui()
  if (!revenue?.length) return null
  return (
    <>
      {revenue.map((r) => {
        const avg = formatMoney(r.average, r.currency, r.digits, i18n.locale)
        const n = new Intl.NumberFormat(i18n.locale).format(r.events)
        return (
          <Stat
            key={r.currency}
            label={
              <>
                <Trans>Revenue</Trans> · {r.currency}
              </>
            }
            value={formatMoney(r.total, r.currency, r.digits, i18n.locale)}
            hint={
              <Trans>
                {n} payments, {avg} on average
              </Trans>
            }
            testId="revenue-tile"
          />
        )
      })}
    </>
  )
}

function Tile({ label, value, help }: { label: string; value: React.ReactNode; help?: string }) {
  return <Stat label={label} value={value} title={help} />
}

function EventDetail({ name }: { name: string }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view, addFilter } = useView()
  const share = useShare()
  const [params, setParams] = useSearchParams()
  usePhoneBackTarget({
    label: t`All events`,
    onClick: () =>
      setParams((p) => {
        const n = new URLSearchParams(p)
        n.delete("event")
        n.delete("prop")
        return n
      }),
  })
  const [other, setOther] = useState("")
  const key = params.get("prop") ?? ""
  const children = property.audience === "children"
  const suggestions = [
    ...(BUILT_IN_URL.includes(name) ? ["url"] : []),
    ...(children ? [] : property.tracked_props),
  ].filter((k, i, all) => all.indexOf(k) === i)
  const only: AnalyticsFilter = { dimension: "event", op: "is", values: [name] }
  const filters = [...view.filters.filter((f) => f.dimension !== "event"), only]
  const totals = useAnalytics(property.id, {
    metrics: ["visitors", "events", "revenue"],
    dimensions: ["event"],
    range: view.range,
    filters,
    limit: 1,
  })
  const row = totals.data?.rows[0]
  const setParam = (k: string, v: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (v === null) next.delete(k)
        else next.set(k, v)
        if (k === "event") next.delete("prop")
        return next
      },
      { replace: k === "prop" }
    )
  const shown = valueText(text, "event", name, i18n.locale)
  return (
    <section className="flex flex-col gap-4" data-testid="analytics-event">
      <div className="flex flex-col items-start gap-1">
        <DetailTitle value={shown} testId="event-name" />
        {shown !== name && (
          <span className="font-mono text-small text-muted-foreground" dir="ltr">
            {name}
          </span>
        )}
      </div>
      <QueryProblem error={totals.error} />
      <StatCard testId="event-totals">
        {totals.isPending ? (
          <>
            <Stat label={text.metric.visitors} value={<Skeleton className="my-1 h-6 w-16" />} />
            <Stat label={text.metric.events} value={<Skeleton className="my-1 h-6 w-16" />} />
          </>
        ) : (
          <>
            <Tile
              label={text.metric.visitors}
              value={formatMetric("visitors", num(row?.metrics, "visitors") ?? 0, i18n.locale)}
            />
            <Tile
              label={text.metric.events}
              value={formatMetric("events", num(row?.metrics, "events") ?? 0, i18n.locale)}
            />
            <RevenueTiles revenue={row?.metrics.revenue} />
          </>
        )}
      </StatCard>
      <div className="flex flex-col gap-2">
        <h3 className="text-body font-medium">
          <Trans>Break down by prop</Trans>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {suggestions.length > 0 && (
            <div className="-mx-1 max-w-bleed overflow-x-auto px-1 py-1">
              <Segmented
                value={suggestions.includes(key) ? key : ""}
                onChange={(v) => setParam("prop", v)}
                label={t`Props`}
                items={suggestions.map((k) => ({ value: k, label: <span dir="ltr">{k}</span>, testId: `prop-${k}` }))}
              />
            </div>
          )}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const k = other.trim()
              if (k) setParam("prop", k)
            }}
          >
            <Input
              size="sm"
              value={other}
              onChange={(e) => setOther(e.target.value)}
              maxLength={300}
              dir="ltr"
              placeholder={suggestions.length > 0 ? t`Other prop` : t`Prop name, like plan`}
              aria-label={t`Prop name`}
              className="w-44"
              data-testid="prop-input"
            />
            <Button type="submit" variant="line" size="bar" disabled={!other.trim()}>
              <Trans>Show</Trans>
            </Button>
          </form>
        </div>
        {children && (
          <p className="text-small text-faint">
            <Trans>Properties for children keep no props, only the address of outbound links and downloads.</Trans>
          </p>
        )}
      </div>
      {key ? (
        <EventTable
          key={key}
          body={{
            metrics: ["visitors", "events", "revenue"],
            dimensions: ["prop"],
            prop: key,
            range: view.range,
            filters,
            order_by: [{ metric: "events", dir: "desc" }],
            limit: 100,
          }}
          dim="prop"
          head={<span dir="ltr">{key}</span>}
          onPick={share ? undefined : (v) => addFilter("prop", v, "is", key)}
          pickTitle={t`Keep only visits with this value`}
          csvName={`${property.name}-${name}-${key}`}
          testId="analytics-props"
        />
      ) : (
        <p className="rounded-panel border border-dashed px-4 py-6 text-center text-body text-faint">
          <Trans>Pick a prop to see the values this event carried.</Trans>
        </p>
      )}
      <p className="mx-1 text-caption text-faint">
        <Trans>
          Props of any name can be broken down for the days the detailed records are kept. Earlier days only have the
          tracked props.
        </Trans>
      </p>
    </section>
  )
}

function EventList() {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view } = useView()
  const share = useShare()
  const [, setParams] = useSearchParams()
  return (
    <section className="flex flex-col gap-3" data-testid="analytics-events">
      <EventTable
        body={{
          metrics: ["visitors", "events", "revenue"],
          dimensions: ["event"],
          range: view.range,
          filters: view.filters,
          order_by: [{ metric: "events", dir: "desc" }],
          limit: 100,
        }}
        dim="event"
        head={text.dimension.event}
        onPick={(v) =>
          setParams((prev) => {
            const next = new URLSearchParams(prev)
            next.set("event", v)
            return next
          })
        }
        pickTitle={t`Show its props`}
        csvName={`${property.name}-events`}
        testId="analytics-table"
      />
      {!share && (
        <Notice icon={MousePointerClickIcon}>
          <p>
            <Trans>
              Events come from track() calls on your pages and apps. Outbound links, downloads and chat opens count when
              the script has their attributes.
            </Trans>
          </p>
          <Link
            to={`/analytics/${property.id}/settings?tab=install&snippet=events`}
            className="w-fit text-small text-brand underline-offset-4 hover:underline"
            data-testid="events-install"
          >
            <Trans>How to send events</Trans>
          </Link>
        </Notice>
      )}
    </section>
  )
}

export function EventsView() {
  const [params] = useSearchParams()
  const event = params.get("event")
  return event ? <EventDetail key={event} name={event} /> : <EventList />
}
