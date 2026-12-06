import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock, type ChartProps } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Stats, type Stat } from "@/components/Stats"
import { createdSince, dayStart, useRecentConversations, useReport } from "@/features/reports/data"
import { hasActivity, moved, ratingShare, slaCounts, slaShare } from "@/features/reports/figures"
import { GroupTable } from "@/features/reports/GroupTable"
import type { ReportPeriod } from "@/features/reports/period"
import { useNow } from "@/hooks/use-now"
import type { ReportValues } from "@/lib/api"
import { formatDateTime, formatSpan } from "@/lib/format"
import { openBucket } from "@/lib/openBucket"

const CHARTS = ["conversations", "replies", "first", "resolution"] as const

function useStats(v: ReportValues | undefined, before: ReportValues | undefined, open: boolean) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const changeNote = open ? t`Includes today so far; the days it is compared with are whole` : undefined
  const time = (key: string, label: string, get: (x?: ReportValues) => number | undefined): Stat[] => {
    const seconds = get(v)
    if (seconds === undefined) return []
    return [
      {
        key,
        label,
        value: formatSpan(seconds, i18n.locale),
        change: moved(seconds, get(before)),
        goodDown: true,
        changeNote,
      },
    ]
  }
  const part = (key: string, label: string, get: (x?: ReportValues) => number | undefined, help?: string): Stat[] => {
    const share = get(v)
    return share === undefined
      ? []
      : [{ key, label, help, value: percent.format(share), change: moved(share, get(before), true), changeNote }]
  }
  const sla = slaCounts(v)
  const met = number.format(sla.met)
  const breached = number.format(sla.breached)
  return [
    { key: "opened", label: t`Came in`, value: number.format(v?.opened ?? 0) },
    {
      key: "closed",
      label: t`Finished`,
      value: number.format(v?.closed ?? 0),
      change: moved(v?.closed, before?.closed),
      changeNote,
    },
    { key: "replies", label: t`Replies`, value: number.format(v?.replies ?? 0) },
    ...time("first", t`First reply`, (x) => x?.first_reply_median_seconds),
    ...time("first90", t`First reply, 90th percentile`, (x) => x?.first_reply_p90_seconds),
    ...time("resolution", t`Resolved in`, (x) => x?.resolution_median_seconds),
    ...part("sla", t`SLA met`, slaShare, t`${met} met, ${breached} breached`),
    ...part("rating", t`Satisfied`, ratingShare),
  ] satisfies Stat[]
}

function HourChart({ product }: { product: string }) {
  const { t, i18n } = useLingui()
  const now = new Date(useNow(60_000))
  const since = dayStart(0, now).toISOString()
  const recent = useRecentConversations(since, product)
  const hours = createdSince(recent.data?.items ?? [], since).map((c) => new Date(c.created_at!).getHours())
  const from = Math.min(8, ...hours)
  const to = Math.max(now.getHours(), from + 5)
  const time = new Intl.DateTimeFormat(i18n.locale, { hour: "2-digit", minute: "2-digit" })
  const number = new Intl.NumberFormat(i18n.locale)
  const rows = Array.from({ length: to - from + 1 }, (_, i) => {
    const at = new Date(now)
    at.setHours(from + i, 0, 0, 0)
    return { at: at.toISOString(), hour: from + i, n: hours.filter((h) => h === from + i).length }
  })
  return (
    <ChartBlock
      bars
      title={t`New conversations by hour`}
      loading={recent.isPending}
      partial={rows.find((r) => r.hour === now.getHours())?.at}
      rows={rows}
      series={[{ key: "n", label: t`New conversations`, color: "var(--chart-1)" }]}
      name={(at) => time.format(new Date(at))}
      format={(v) => number.format(v)}
    />
  )
}

export function SupportOverview({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { get, set, query, previous, valid, preset, product } = period
  const report = useReport(query, valid)
  const before = useReport(previous, valid)
  const data = report.data
  const stats = useStats(data?.totals, before.data?.totals, period.range.to >= period.today)
  const chart = CHARTS.find((c) => c === get("chart")) ?? "conversations"
  const number = new Intl.NumberFormat(i18n.locale)
  const names = {
    conversations: t`Conversations`,
    replies: t`Replies`,
    first: t`First reply`,
    resolution: t`Resolved in`,
  }
  const timed = chart === "first" || chart === "resolution"
  const series: Record<(typeof CHARTS)[number], ChartProps["series"]> = {
    conversations: [
      { key: "opened", label: t`Came in`, color: "var(--chart-1)" },
      { key: "closed", label: t`Finished`, color: "var(--chart-3)", dashed: true },
    ],
    replies: [{ key: "replies", label: t`Replies`, color: "var(--chart-1)" }],
    first: [
      { key: "first_reply_median_seconds", label: t`Median`, color: "var(--chart-1)" },
      { key: "first_reply_p90_seconds", label: t`90th percentile`, color: "var(--chart-3)", dashed: true },
    ],
    resolution: [
      { key: "resolution_median_seconds", label: t`Median`, color: "var(--chart-1)" },
      { key: "resolution_p90_seconds", label: t`90th percentile`, color: "var(--chart-3)", dashed: true },
    ],
  }
  const label = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: "UTC",
    month: "short",
    ...(query.granularity === "month" ? { year: "numeric" } : { day: "numeric" }),
  })
  if (report.error && !data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  if (data && !hasActivity(data.totals) && !data.series.some((p) => hasActivity(p.values)))
    return (
      <EmptyPage
        title={<Trans>No activity in this period</Trans>}
        text={<Trans>Nothing was opened, replied to or closed here. Try a longer period or other filters.</Trans>}
      />
    )
  const built = data?.built_until ? formatDateTime(data.built_until, i18n.locale) : ""
  const rows = (data?.series ?? []).map(({ start, values }) => ({
    at: start,
    opened: values.opened ?? 0,
    closed: values.closed ?? 0,
    replies: values.replies ?? 0,
    first_reply_median_seconds: values.first_reply_median_seconds,
    first_reply_p90_seconds: values.first_reply_p90_seconds,
    resolution_median_seconds: values.resolution_median_seconds,
    resolution_p90_seconds: values.resolution_p90_seconds,
  }))
  const { partial } = openBucket(
    rows.map((r) => r.at),
    query.granularity
  )
  const measured =
    !timed ||
    rows.some((r) => r[chart === "first" ? "first_reply_median_seconds" : "resolution_median_seconds"] !== undefined)
  return (
    <div className="flex flex-col gap-8">
      <Stats stats={stats} loading={!data} focal="first" />
      {preset === "today" ? (
        <HourChart product={product} />
      ) : (
        <ChartBlock
          title={names[chart]}
          actions={
            <Choices
              size="sm"
              label={t`Chart`}
              value={chart}
              options={CHARTS.map((c) => [c, names[c]] as const)}
              onChange={(c) => set({ chart: c === "conversations" ? "" : c })}
            />
          }
          loading={!data}
          rows={measured ? rows : []}
          partial={partial}
          empty={<Trans>Nothing was measured in this period.</Trans>}
          series={series[chart]}
          name={(at) => label.format(new Date(`${at}T00:00:00Z`))}
          format={(v) => (timed ? formatSpan(v, i18n.locale) : number.format(v))}
          decimals={timed}
        />
      )}
      <GroupTable period={period} />
      {data && (
        <p className="text-xs text-muted-foreground">
          {built ? <Trans>Data up to {built}</Trans> : <Trans>The figures are still being prepared.</Trans>}
        </p>
      )}
    </div>
  )
}
