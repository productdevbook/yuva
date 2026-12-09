import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable } from "@/components/DataTable"
import { Card, Flush } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import { hasActivity } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { useFigureColumns, type FigureRow } from "@/features/reports/team/columns"
import type { ReportValues } from "@/lib/api"
import { useTeams } from "@/lib/workspace"

type Row = FigureRow & { members?: number }

export function TeamTable({ period, totals }: { period: ReportPeriod; totals?: ReportValues }) {
  const { t, i18n } = useLingui()
  const teams = useTeams().data ?? []
  const report = useReport({ ...period.query, group_by: "team" }, period.valid)
  const [sort, setSort] = useState("opened")
  const columns = useFigureColumns<Row>(sort, setSort, true, report.data?.targets)
  const number = new Intl.NumberFormat(i18n.locale)
  if (teams.length === 0) return null
  const rows: Row[] = (report.data?.groups ?? []).flatMap(({ key, totals: v }) => {
    if (!hasActivity(v)) return []
    const team = teams.find((x) => x.id === key)
    return [
      {
        key: key ?? "none",
        name: key ? (team?.name ?? t`Deleted team`) : t`Conversations without a team`,
        v,
        members: team?.member_ids.length,
      },
    ]
  })
  const picked = columns.find((c) => c.key === sort)
  rows.sort(
    (a, b) => Number(a.key === "none") - Number(b.key === "none") || (picked?.get(b.v) ?? -1) - (picked?.get(a.v) ?? -1)
  )
  return (
    <Card
      title={<Trans>Teams</Trans>}
      note={t`${number.format(teams.length)} teams`}
      footer={
        <>
          <span className="min-w-0 flex-1">
            <Trans>A conversation counts for the team it is given to now. A member can be in more than one team.</Trans>
          </span>
          <Download query={{ ...period.query, group_by: "team" }} disabled={!period.valid} />
        </>
      }
    >
      <Flush>
        <DataTable
          label={t`Teams`}
          rows={rows}
          rowKey={(r) => r.key}
          loading={!report.data}
          total={totals && rows.length > 0 ? { key: "total", name: t`All teams`, v: totals } : undefined}
          empty={<Trans>No team had any activity in this period.</Trans>}
          columns={[
            {
              key: "team",
              head: t`Team`,
              text: true,
              cell: (r) => <span className={r.key === "none" ? "text-muted-foreground" : "font-medium"}>{r.name}</span>,
            },
            {
              key: "members",
              head: t`Members`,
              from: "md",
              cell: (r) =>
                r.key === "total"
                  ? number.format(new Set(teams.flatMap((x) => x.member_ids)).size)
                  : r.members === undefined
                    ? "—"
                    : number.format(r.members),
            },
            ...columns.map(({ get: _, ...c }) => c),
          ]}
        />
      </Flush>
    </Card>
  )
}
