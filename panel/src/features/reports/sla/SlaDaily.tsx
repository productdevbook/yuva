import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { Card, CardBody } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { slaCounts, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import type { ReportValues } from "@/lib/api"
import { openBucket } from "@/lib/openBucket"

const SHOWS = ["breached", "share"] as const

export function SlaDaily({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { query, previous, valid, get, set } = period
  const report = useReport(query, valid)
  const before = useReport({ ...previous, granularity: query.granularity }, valid)
  const show = SHOWS.find((s) => s === get("sla")) ?? "breached"
  const pick = (v: ReportValues | undefined) =>
    !v ? undefined : show === "breached" ? slaCounts(v).breached : slaShare(v)
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const label = new Intl.DateTimeFormat(i18n.locale, {
    timeZone: "UTC",
    month: "short",
    ...(query.granularity === "month" ? { year: "numeric" } : { day: "numeric" }),
  })
  const earlier = before.data?.series ?? []
  const rows = (report.data?.series ?? []).map(({ start, values }, i) => ({
    at: start,
    before: pick(earlier[i]?.values),
    now: pick(values),
  }))
  const { partial } = openBucket(
    rows.map((r) => r.at),
    query.granularity
  )
  const names = { breached: t`Breached`, share: t`Met share` }
  const title = {
    day: t`Breached targets by day`,
    week: t`Breached targets by week`,
    month: t`Breached targets by month`,
  }[query.granularity]
  return (
    <Card>
      <CardBody className="pt-3.5">
        <ChartBlock
          bars
          title={title}
          actions={
            <Choices
              size="sm"
              label={t`Show`}
              value={show}
              options={SHOWS.map((s) => [s, names[s]] as const)}
              onChange={(s) => set({ sla: s === "breached" ? "" : s })}
            />
          }
          loading={!report.data}
          rows={rows}
          partial={partial}
          compared
          empty={<Trans>Nothing was measured in this period.</Trans>}
          series={[
            { key: "before", label: t`Previous period`, color: "var(--chart-3)" },
            { key: "now", label: t`This period`, color: "var(--chart-1)" },
          ]}
          name={(at) => label.format(new Date(`${at}T00:00:00Z`))}
          format={(v) => (show === "share" ? percent.format(v) : number.format(v))}
          decimals={show === "share"}
        />
      </CardBody>
    </Card>
  )
}
