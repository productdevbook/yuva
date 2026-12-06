import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable } from "@/components/DataTable"
import { ListError } from "@/components/ListError"
import { PersonAvatar } from "@/components/PersonAvatar"
import { useReport } from "@/features/reports/data"
import { ratingShare, slaCounts } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { memberName, useMemberMap } from "@/lib/workspace"

type Sort = "replies" | "closed" | "rating"

export function Members({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const [sort, setSort] = useState<Sort>("replies")
  const report = useReport({ ...period.query, group_by: "member" }, period.valid)
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  if (report.error && !report.data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  const people = (report.data?.groups ?? []).flatMap(({ key, totals: v }) => {
    if (!key || !(v.replies || v.closed)) return []
    const member = members.get(key)
    return [
      {
        key,
        name: member ? memberName(member) : t`Deleted member`,
        replies: v.replies ?? 0,
        closed: v.closed ?? 0,
        rating: ratingShare(v),
        rated: (v.ratings?.good ?? 0) + (v.ratings?.bad ?? 0),
        sla: slaCounts(v),
      },
    ]
  })
  people.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || b.replies - a.replies || b.closed - a.closed)
  const sorter = (key: Sort) => ({ active: sort === key, desc: true, onSort: () => setSort(key) })
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        label={t`Members`}
        rows={people}
        rowKey={(p) => p.key}
        loading={!report.data}
        empty={<Trans>Nobody has replied or closed anything in this period.</Trans>}
        columns={[
          {
            key: "member",
            head: t`Member`,
            text: true,
            cell: (p) => (
              <span className="flex min-w-0 items-center gap-2.5">
                <PersonAvatar name={p.name} size="sm" />
                <span className="truncate font-medium">{p.name}</span>
              </span>
            ),
          },
          { key: "replies", head: t`Replies`, sort: sorter("replies"), cell: (p) => number.format(p.replies) },
          { key: "closed", head: t`Finished`, sort: sorter("closed"), cell: (p) => number.format(p.closed) },
          {
            key: "rating",
            head: t`Satisfied`,
            from: "sm",
            sort: sorter("rating"),
            cell: (p) => {
              const rated = number.format(p.rated)
              return p.rating !== undefined && <span title={t`${rated} rated`}>{percent.format(p.rating)}</span>
            },
          },
          ...(people.some((p) => p.sla.met + p.sla.breached > 0)
            ? [
                {
                  key: "sla",
                  head: t`SLA met / breached`,
                  from: "md" as const,
                  cell: ({ sla }: (typeof people)[number]) =>
                    sla.met + sla.breached > 0 && `${number.format(sla.met)} / ${number.format(sla.breached)}`,
                },
              ]
            : []),
        ]}
      />
    </div>
  )
}
