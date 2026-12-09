import { Plural, useLingui } from "@lingui/react/macro"

import type { Column } from "@/components/DataTable"
import { ratingShare, slaCounts } from "@/features/reports/figures"
import { Marked, TargetHead } from "@/features/reports/targets/Marked"
import { missed, type ReportTarget, type TargetMetric } from "@/features/reports/targets/targets"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"

export type FigureRow = { key: string; name: string; v: ReportValues }

type FigureColumn<R extends FigureRow> = Column<R> & { get: (v: ReportValues) => number | undefined }

export function useFigureColumns<R extends FigureRow>(
  sort: string,
  setSort: (key: string) => void,
  opened = false,
  targets?: ReportTarget[]
): FigureColumn<R>[] {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (s: number | undefined) => (s === undefined ? "—" : formatSpan(s, i18n.locale))
  const timed = (metric: TargetMetric, v: ReportValues, s: number | undefined) => (
    <Marked missed={missed(targets, metric, v)}>{span(s)}</Marked>
  )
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
      head: <TargetHead head={t`First reply`} sub={t`median`} targets={targets} metric="first_reply_median" />,
      get: (v) => v.first_reply_median_seconds,
      sort: sorter("first"),
      cell: (r) => timed("first_reply_median", r.v, r.v.first_reply_median_seconds),
    },
    {
      key: "first90",
      head: <TargetHead head={t`90th percentile`} targets={targets} metric="first_reply_p90" />,
      from: "lg",
      get: (v) => v.first_reply_p90_seconds,
      sort: sorter("first90"),
      cell: (r) => timed("first_reply_p90", r.v, r.v.first_reply_p90_seconds),
    },
    {
      key: "resolution",
      head: <TargetHead head={t`Resolved in`} targets={targets} metric="resolution_median" />,
      from: "md",
      get: (v) => v.resolution_median_seconds,
      sort: sorter("resolution"),
      cell: (r) => timed("resolution_median", r.v, r.v.resolution_median_seconds),
    },
    {
      key: "rating",
      head: <TargetHead head={t`Satisfied`} targets={targets} metric="good_rating_share" />,
      from: "sm",
      get: ratingShare,
      sort: sorter("rating"),
      cell: (r) => {
        const share = ratingShare(r.v)
        const rated = (r.v.ratings?.good ?? 0) + (r.v.ratings?.bad ?? 0)
        if (share === undefined) return "—"
        return (
          <span className="flex flex-col items-end">
            <Marked missed={missed(targets, "good_rating_share", r.v)}>{percent.format(share)}</Marked>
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
