import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { DataTable } from "@/components/DataTable"
import { Card, Flush } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { slaCounts, slaShare } from "@/features/reports/figures"
import { GROUPS, useGroups } from "@/features/reports/GroupTable"
import type { ReportPeriod } from "@/features/reports/period"
import type { ReportGroupBy } from "@/lib/api"

const WHERE: ReportGroupBy[] = [...GROUPS, "sla_policy"]

export function SlaWhere({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const by = WHERE.find((g) => g === period.get("where")) ?? (period.product ? "channel" : "inbox")
  const now = useGroups(period, by)
  const before = useGroups({ ...period, query: { ...period.previous, granularity: period.query.granularity } }, by)
  const totals = useReport(period.query, period.valid).data?.totals
  const earlier = useReport(period.previous, period.valid).data?.totals
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const names: Record<ReportGroupBy, string> = {
    inbox: t`Product`,
    channel: t`Channel`,
    label: t`Label`,
    team: t`Team`,
    member: t`Member`,
    sla_policy: t`SLA policy`,
  }
  const rows = now.rows
    .filter((r) => slaCounts(r.v).met + slaCounts(r.v).breached > 0)
    .toSorted((a, b) => slaCounts(b.v).breached - slaCounts(a.v).breached)
  const most = Math.max(1, ...rows.map((r) => slaCounts(r.v).breached))
  const old = (key: string) =>
    key === "total" ? slaShare(earlier) : slaShare(before.rows.find((r) => r.key === key)?.v)
  return (
    <Card
      title={<Trans>Where targets were breached</Trans>}
      actions={
        <Choices
          size="sm"
          label={t`Group by`}
          value={by}
          options={WHERE.map((g) => [g, names[g]] as const)}
          onChange={(g) => period.set({ where: g === "inbox" ? "" : g })}
        />
      }
      footer={<Trans>Only conversations under an SLA policy count here.</Trans>}
    >
      <Flush>
        <DataTable
          label={t`Where targets were breached`}
          rows={rows}
          rowKey={(r) => r.key}
          loading={now.loading}
          total={totals && rows.length > 0 ? { key: "total", name: t`All`, v: totals } : undefined}
          empty={<Trans>No target was measured in this period.</Trans>}
          columns={[
            {
              key: "name",
              head: names[by],
              text: true,
              cell: (r) => <span className="font-medium">{r.name}</span>,
            },
            { key: "met", head: t`Met`, cell: (r) => number.format(slaCounts(r.v).met) },
            {
              key: "breached",
              head: t`Breached`,
              cell: (r) => {
                const n = slaCounts(r.v).breached
                return (
                  <span className="inline-flex items-center justify-end gap-3">
                    {r.key !== "total" && (
                      <span aria-hidden className="hidden h-2 w-16 sm:block">
                        <span
                          className="ms-auto block h-full rounded-s-full bg-chart-1"
                          style={{ width: `${Math.max(3, (n / most) * 100)}%` }}
                        />
                      </span>
                    )}
                    {number.format(n)}
                  </span>
                )
              },
            },
            {
              key: "share",
              head: t`Met share`,
              cell: (r) => {
                const s = slaShare(r.v)
                return s === undefined ? "—" : percent.format(s)
              },
            },
            {
              key: "before",
              head: t`Previous period`,
              from: "sm",
              cell: (r) => {
                const s = old(r.key)
                return s === undefined ? "—" : percent.format(s)
              },
            },
          ]}
        />
      </Flush>
    </Card>
  )
}
