import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock } from "@/components/ChartBlock"
import { DataTable } from "@/components/DataTable"
import { costDays } from "@/features/reports/ai/data"
import { Card, CardBody, Flush } from "@/features/reports/Card"
import { useMoney } from "@/features/settings/ai/text"
import { useNow } from "@/hooks/use-now"
import type { AiPurpose, AiReport, AiReportCost } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

function CostTable({ label, rows }: { label: string; rows: { key: string; name: string; cost: number }[] }) {
  const { t } = useLingui()
  const { exact } = useMoney()
  return (
    <Card title={label}>
      <Flush>
        <DataTable
          label={label}
          rows={rows.toSorted((a, b) => b.cost - a.cost)}
          rowKey={(r) => r.key}
          empty={<Trans>Nothing was measured in this period.</Trans>}
          columns={[
            { key: "name", head: t`Name`, text: true, cell: (r) => <bdi className="font-medium">{r.name}</bdi> },
            { key: "cost", head: t`Cost`, cell: (r) => exact(r.cost) },
          ]}
        />
      </Flush>
    </Card>
  )
}

export function Cost({ report, cost }: { report: AiReport; cost: AiReportCost }) {
  const { t, i18n } = useLingui()
  const { exact } = useMoney()
  const inboxes = useInboxes().data ?? []
  const today = new Date(useNow(60_000)).toISOString().slice(0, 10)
  const day = new Intl.DateTimeFormat(i18n.locale, { timeZone: "UTC", day: "numeric", month: "short" })
  const total = exact(cost.total_usd)
  const purposes: Record<AiPurpose, string> = {
    answer: t`Answers it sent by itself`,
    draft: t`Drafts for the team`,
    summary: t`Notes after a handover`,
    try: t`Try it`,
    question: t`Saved questions`,
    file: t`Reading files`,
    test: t`Tests of the key`,
  }
  return (
    <>
      <Card footer={<Trans>{total} by Yuva’s own count from the list prices. The days are in UTC.</Trans>}>
        <CardBody className="pt-3.5">
          <ChartBlock
            bars
            title={t`Cost by day`}
            rows={cost.days.length > 0 ? costDays(report, today) : []}
            partial={today}
            empty={<Trans>Nothing was measured in this period.</Trans>}
            series={[{ key: "cost", label: t`Cost`, color: "var(--chart-1)" }]}
            name={(at) => day.format(new Date(`${at}T00:00:00Z`))}
            format={exact}
            decimals
          />
        </CardBody>
      </Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <CostTable
          label={t`Cost by inbox`}
          rows={cost.inboxes.map(({ inbox_id: id, cost_usd }) => ({
            key: id ?? "key",
            name: id ? (inboxes.find((i) => i.id === id)?.name ?? t`Deleted inbox`) : purposes.test,
            cost: cost_usd,
          }))}
        />
        <CostTable
          label={t`Cost by purpose`}
          rows={cost.purposes.map((p) => ({ key: p.purpose, name: purposes[p.purpose], cost: p.cost_usd }))}
        />
      </div>
    </>
  )
}
