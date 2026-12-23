import { Trans } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { useReport } from "@/features/reports/data"
import { hasActivity } from "@/features/reports/figures"
import { GroupTable } from "@/features/reports/GroupTable"
import { RankCards } from "@/features/reports/RankCards"
import type { ReportPeriod } from "@/features/reports/period"
import { SupportFigures } from "@/features/reports/SupportFigures"

export function SupportOverview({ period }: { period: ReportPeriod }) {
  const { query, valid } = period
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
    </>
  )
}
