import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Card, CardBody } from "@/features/reports/Card"
import { createdSince, dayStart, useRecentConversations, useReport } from "@/features/reports/data"
import { hasActivity } from "@/features/reports/figures"
import { GroupTable } from "@/features/reports/GroupTable"
import { HoursCard } from "@/features/reports/HoursCard"
import type { ReportPeriod } from "@/features/reports/period"
import { SupportSummary } from "@/features/reports/SupportSummary"
import { TargetsCard } from "@/features/reports/targets/TargetsCard"
import { goalOf } from "@/features/reports/targets/targets"
import { WhyFirstReply } from "@/features/reports/WhyFirstReply"
import { useNow } from "@/hooks/use-now"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import { openBucket } from "@/lib/openBucket"

const CHARTS = ["conversations", "replies", "first", "resolution"] as const
type Chart = (typeof CHARTS)[number]

const PICK: Record<Chart, (v: ReportValues) => number | undefined> = {
  conversations: (v) => v.opened ?? 0,
  replies: (v) => v.replies ?? 0,
  first: (v) => v.first_reply_median_seconds,
  resolution: (v) => v.resolution_median_seconds,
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

function SupportChart({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { get, set, query, previous, valid } = period
  const report = useReport(query, valid)
  const before = useReport({ ...previous, granularity: query.granularity }, valid)
  const chart = CHARTS.find((c) => c === get("chart")) ?? "conversations"
  const timed = chart === "first" || chart === "resolution"
  const number = new Intl.NumberFormat(i18n.locale)
  const names: Record<Chart, string> = {
    conversations: t`Conversations`,
    replies: t`Replies`,
    first: t`First reply`,
    resolution: t`Resolved in`,
  }
  const label = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: "UTC",
    month: "short",
    ...(query.granularity === "month" ? { year: "numeric" } : { day: "numeric" }),
  })
  const span = new Intl.DateTimeFormat(i18n.locale, { timeZone: "UTC", day: "numeric", month: "short" })
  const current = span.formatRange(new Date(`${period.range.from}T12:00:00Z`), new Date(`${period.range.to}T12:00:00Z`))
  const earlier = before.data?.series ?? []
  const rows = (report.data?.series ?? []).map(({ start, values }, i) => {
    const old = earlier[i]?.values
    return { at: start, now: PICK[chart](values), before: old ? PICK[chart](old) : undefined }
  })
  const { partial } = openBucket(
    rows.map((r) => r.at),
    query.granularity
  )
  const measured = rows.some((r) => r.now !== undefined)
  const goal = timed
    ? goalOf(report.data?.targets, chart === "first" ? "first_reply_median" : "resolution_median")
    : undefined
  const goalText = goal === undefined ? "" : formatSpan(goal, i18n.locale)
  return (
    <Card>
      <CardBody className="pt-3.5">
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
          loading={!report.data}
          rows={measured ? rows : []}
          partial={partial}
          compared
          empty={<Trans>Nothing was measured in this period.</Trans>}
          series={[
            { key: "now", label: timed ? t`Median, ${current}` : current, color: "var(--chart-1)" },
            { key: "before", label: t`Previous period`, color: "var(--chart-3)", dashed: true },
          ]}
          name={(at) => label.format(new Date(`${at}T00:00:00Z`))}
          format={(v) => (timed ? formatSpan(v, i18n.locale) : number.format(v))}
          decimals={timed}
          target={goal === undefined ? undefined : { value: goal, label: t`Target ${goalText}` }}
        />
      </CardBody>
    </Card>
  )
}

export function SupportOverview({ period }: { period: ReportPeriod }) {
  const { query, previous, valid, preset, product } = period
  const report = useReport(query, valid)
  const before = useReport(previous, valid)
  const data = report.data
  if (report.error && !data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  if (data && !hasActivity(data.totals) && !data.series.some((p) => hasActivity(p.values)))
    return (
      <EmptyPage
        title={<Trans>No activity in this period</Trans>}
        text={<Trans>Nothing was opened, replied to or closed here. Try a longer period or other filters.</Trans>}
      />
    )
  return (
    <>
      <SupportSummary
        now={data?.totals}
        before={before.data?.totals}
        built={data?.built_until}
        open={period.range.to >= period.today}
      />
      <TargetsCard targets={data?.targets} totals={data?.totals} product={product} />
      {preset === "today" ? (
        <Card>
          <CardBody className="pt-3.5">
            <HourChart product={product} />
          </CardBody>
        </Card>
      ) : (
        <SupportChart period={period} />
      )}
      {preset !== "today" && <WhyFirstReply period={period} />}
      <HoursCard period={period} />
      <GroupTable period={period} totals={data?.totals} targets={data?.targets} />
    </>
  )
}
