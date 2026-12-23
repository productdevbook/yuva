import { Trans } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { useReport } from "@/features/reports/data"
import { hasActivity } from "@/features/reports/figures"
import { GroupTable } from "@/features/reports/GroupTable"
import { HoursCard } from "@/features/reports/HoursCard"
import { RankCards } from "@/features/reports/RankCards"
import type { ReportPeriod } from "@/features/reports/period"
import { SupportFigures } from "@/features/reports/SupportFigures"
import { TargetsCard } from "@/features/reports/targets/TargetsCard"
import { WhyFirstReply } from "@/features/reports/WhyFirstReply"

export function SupportOverview({ period }: { period: ReportPeriod }) {
  const { query, valid, preset, product } = period
  const report = useReport(query, valid)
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
      <SupportFigures period={period} />
      <RankCards period={period} />
      <GroupTable period={period} totals={data?.totals} targets={data?.targets} />
      <TargetsCard targets={data?.targets} totals={data?.totals} product={product} />
      {preset !== "today" && <WhyFirstReply period={period} />}
      <HoursCard period={period} />
    </>
  )
}
