import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable, type Column } from "@/components/DataTable"
import { ListError } from "@/components/ListError"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Card, Flush } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import type { ReportPeriod } from "@/features/reports/period"
import { Sentence, Value } from "@/features/reports/Sentence"
import { goalOf } from "@/features/reports/targets/targets"
import { TeamNotes } from "@/features/reports/team/TeamNotes"
import { TeamScatter } from "@/features/reports/team/TeamScatter"
import { TeamTable } from "@/features/reports/team/TeamTable"
import { useFigureColumns, type FigureRow } from "@/features/reports/team/columns"
import type { ReportValues } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { memberName, useMemberMap, useTeams } from "@/lib/workspace"

type Row = FigureRow & { role?: string; teams?: string }

function Bar({ value, most }: { value: number; most: number }) {
  return (
    <span aria-hidden className="hidden h-2 w-24 lg:block">
      <span
        className="block h-full rounded-e-full bg-chart-1"
        style={{ width: `${Math.max(2, (value / most) * 100)}%` }}
      />
    </span>
  )
}

function Lead({ totals, goal }: { totals: ReportValues; goal?: number }) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const replies = number.format(totals.replies ?? 0)
  const closed = number.format(totals.closed ?? 0)
  const first = totals.first_reply_median_seconds
  const median = first === undefined ? "" : formatSpan(first, i18n.locale)
  const target = goal === undefined ? "" : formatSpan(goal, i18n.locale)
  return (
    <Sentence>
      <Trans>
        In this period the team gave <Value>{replies}</Value> replies and finished <Value>{closed}</Value>{" "}
        conversations.
      </Trans>{" "}
      {median && goal === undefined && (
        <Trans>
          The median first reply was <Value>{median}</Value>.
        </Trans>
      )}
      {median && goal !== undefined && (
        <Trans>
          The median first reply was <Value>{median}</Value>, against a target of {target}.
        </Trans>
      )}
    </Sentence>
  )
}

export function TeamReport({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const teams = useTeams().data ?? []
  const text = useEnumText()
  const report = useReport({ ...period.query, group_by: "member" }, period.valid)
  const [sort, setSort] = useState("replies")
  const columns = useFigureColumns(sort, setSort, false, report.data?.targets)
  const number = new Intl.NumberFormat(i18n.locale)
  if (report.error && !report.data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  const rows: Row[] = (report.data?.groups ?? []).flatMap(({ key, totals: v }) => {
    if (!key || !(v.replies || v.closed)) return []
    const member = members.get(key)
    const in_ = teams.filter((x) => x.member_ids.includes(key)).map((x) => x.name)
    return [
      {
        key,
        name: member ? memberName(member) : t`Deleted member`,
        v,
        role: member && text.role[member.role],
        teams: in_.length ? in_.join(", ") : t`no team`,
      },
    ]
  })
  const picked = columns.find((c) => c.key === sort)
  rows.sort((a, b) => (picked?.get(b.v) ?? -1) - (picked?.get(a.v) ?? -1) || (b.v.replies ?? 0) - (a.v.replies ?? 0))
  const most = Math.max(1, ...rows.map((r) => r.v.replies ?? 0))
  const totals = report.data?.totals
  const table: Column<Row>[] = [
    {
      key: "member",
      head: t`Member`,
      text: true,
      cell: (r) =>
        r.key === "total" ? (
          <span className="font-medium">{r.name}</span>
        ) : (
          <span className="flex min-w-0 items-center gap-2.5">
            <PersonAvatar name={r.name} size="sm" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {[r.role, r.teams].filter(Boolean).join(" · ")}
              </span>
            </span>
          </span>
        ),
    },
    {
      key: "bar",
      head: "",
      from: "lg",
      cell: (r) => (r.key === "total" ? null : <Bar value={r.v.replies ?? 0} most={most} />),
    },
    ...columns.map(({ get: _, ...c }) => c),
  ]
  return (
    <>
      {totals && <Lead totals={totals} goal={goalOf(report.data?.targets, "first_reply_median")} />}
      <Card
        title={<Trans>Members</Trans>}
        note={rows.length > 0 && t`${number.format(rows.length)} members`}
        footer={
          <>
            <span className="min-w-0 flex-1">
              <Trans>
                First reply counts for the member who sent it; resolution for the member who closed; satisfaction and
                SLA for the assigned member. The total also counts what was not written to a member.
              </Trans>
            </span>
            <Download query={{ ...period.query, group_by: "member" }} disabled={!period.valid} />
          </>
        }
      >
        <Flush>
          <DataTable
            label={t`Members`}
            rows={rows}
            rowKey={(r) => r.key}
            loading={!report.data}
            total={totals && rows.length > 0 ? { key: "total", name: t`Whole team`, v: totals } : undefined}
            empty={<Trans>Nobody has replied or closed anything in this period.</Trans>}
            columns={table}
          />
        </Flush>
      </Card>
      <div className="grid gap-4 empty:hidden lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
        {rows.length > 1 && <TeamScatter rows={rows} goal={goalOf(report.data?.targets, "first_reply_median")} />}
        <TeamNotes rows={rows} targets={report.data?.targets} />
      </div>
      <TeamTable period={period} totals={totals} />
    </>
  )
}
