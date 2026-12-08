import { Plural, useLingui } from "@lingui/react/macro"

import type { Column } from "@/components/DataTable"
import { ratingShare, slaCounts } from "@/features/reports/figures"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"

export type FigureRow = { key: string; name: string; v: ReportValues }

type FigureColumn<R extends FigureRow> = Column<R> & { get: (v: ReportValues) => number | undefined }

export function useFigureColumns<R extends FigureRow>(
  sort: string,
  setSort: (key: string) => void,
  opened = false
): FigureColumn<R>[] {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (s: number | undefined) => (s === undefined ? "—" : formatSpan(s, i18n.locale))
  const sorter = (key: string) => ({ active: sort === key, desc: true, onSort: () => setSort(key) })
  const columns: FigureColumn<R>[] = [
    {
      key: "opened",
      head: t`Came in`,
      get: (v) => v.opened ?? 0,
      sort: sorter("opened"),
      cell: (r) => number.format(r.v.opened ?? 0),
    },
    {
      key: "replies",
      head: t`Replies`,
      get: (v) => v.replies ?? 0,
      sort: sorter("replies"),
      cell: (r) => number.format(r.v.replies ?? 0),
    },
    {
      key: "closed",
      head: t`Finished`,
      from: "sm",
      get: (v) => v.closed ?? 0,
      sort: sorter("closed"),
      cell: (r) => number.format(r.v.closed ?? 0),
    },
    {
      key: "first",
      head: t`First reply`,
      help: t`Median`,
      get: (v) => v.first_reply_median_seconds,
      sort: sorter("first"),
      cell: (r) => span(r.v.first_reply_median_seconds),
    },
    {
      key: "first90",
      head: t`90th percentile`,
      from: "lg",
      get: (v) => v.first_reply_p90_seconds,
      sort: sorter("first90"),
      cell: (r) => span(r.v.first_reply_p90_seconds),
    },
    {
      key: "resolution",
      head: t`Resolved in`,
      from: "md",
      get: (v) => v.resolution_median_seconds,
      sort: sorter("resolution"),
      cell: (r) => span(r.v.resolution_median_seconds),
    },
    {
      key: "rating",
      head: t`Satisfied`,
      from: "sm",
      get: ratingShare,
      sort: sorter("rating"),
      cell: (r) => {
        const share = ratingShare(r.v)
        const rated = (r.v.ratings?.good ?? 0) + (r.v.ratings?.bad ?? 0)
        if (share === undefined) return "—"
        return (
          <span className="flex flex-col items-end">
            {percent.format(share)}
            <span className="text-xs text-muted-foreground">
              <Plural value={rated} one="# rating" other="# ratings" />
            </span>
          </span>
        )
      },
    },
    {
      key: "sla",
      head: t`SLA met / breached`,
      from: "md",
      get: (v) => slaCounts(v).breached,
      sort: sorter("sla"),
      cell: (r) => {
        const { met, breached } = slaCounts(r.v)
        return met + breached > 0 ? `${number.format(met)} / ${number.format(breached)}` : "—"
      },
    },
  ]
  return opened ? columns : columns.filter((c) => c.key !== "opened")
}
