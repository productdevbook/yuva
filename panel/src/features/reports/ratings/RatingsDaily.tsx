import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { Card, CardBody } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { ratingShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { goalOf } from "@/features/reports/targets/targets"
import { openBucket } from "@/lib/openBucket"

const SHOWS = ["count", "share"] as const

export function RatingsDaily({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { query, previous, valid, get, set } = period
  const report = useReport(query, valid)
  const before = useReport({ ...previous, granularity: query.granularity }, valid)
  const show = SHOWS.find((s) => s === get("rated")) ?? "count"
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const label = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: "UTC",
    month: "short",
    ...(query.granularity === "month" ? { year: "numeric" } : { day: "numeric" }),
  })
  const earlier = before.data?.series ?? []
  const rows = (report.data?.series ?? []).map(({ start, values }, i) =>
    show === "count"
      ? { at: start, good: values.ratings?.good ?? 0, bad: -(values.ratings?.bad ?? 0) }
      : { at: start, now: ratingShare(values), before: ratingShare(earlier[i]?.values) }
  )
  const { partial } = openBucket(
    rows.map((r) => r.at),
    query.granularity
  )
  const names = { count: t`Count`, share: t`Share` }
  const goal = show === "share" ? goalOf(report.data?.targets, "good_rating_share") : undefined
  const goalText = goal === undefined ? "" : percent.format(goal)
  const title = { day: t`Ratings by day`, week: t`Ratings by week`, month: t`Ratings by month` }[query.granularity]
  return (
    <Card>
      <CardBody className="pt-3.5">
        <ChartBlock
          bars={show === "count"}
          title={title}
          actions={
            <Choices
              size="sm"
              label={t`Show`}
              value={show}
              options={SHOWS.map((s) => [s, names[s]] as const)}
              onChange={(s) => set({ rated: s === "count" ? "" : s })}
            />
          }
          loading={!report.data}
          rows={rows}
          partial={partial}
          compared={show === "share"}
          empty={<Trans>Nobody rated a conversation in this period.</Trans>}
          series={
            show === "count"
              ? [
                  { key: "good", label: t`Good, above zero`, color: "var(--good)" },
                  { key: "bad", label: t`Bad, below zero`, color: "var(--late)" },
                ]
              : [
                  { key: "now", label: t`Satisfied, this period`, color: "var(--chart-1)" },
                  { key: "before", label: t`Previous period`, color: "var(--chart-3)", dashed: true },
                ]
          }
          name={(at) => label.format(new Date(`${at}T00:00:00Z`))}
          format={(v) => (show === "share" ? percent.format(v) : number.format(Math.abs(v)))}
          decimals={show === "share"}
          target={goal === undefined ? undefined : { value: goal, label: t`Target ${goalText}` }}
        />
      </CardBody>
    </Card>
  )
}
