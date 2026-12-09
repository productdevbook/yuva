import { Trans, useLingui } from "@lingui/react/macro"

import { Skeleton } from "@/components/ui/skeleton"
import { Card } from "@/features/reports/Card"
import { Delta } from "@/features/reports/Delta"
import { ratingShare, slaShare } from "@/features/reports/figures"
import type { ReportValues } from "@/lib/api"
import { formatDateTime, formatSpan } from "@/lib/format"

type Figure = {
  key: string
  label: string
  get: (v: ReportValues | undefined) => number | undefined
  show: (n: number) => string
  points?: boolean
  goodDown?: boolean
}

export function DataNote({ built, open }: { built?: string; open: boolean }) {
  const { i18n } = useLingui()
  const until = built ? formatDateTime(built, i18n.locale) : ""
  return (
    <span>
      {open && <Trans>Today is included so far; the days it is compared with are whole.</Trans>}{" "}
      {until && <Trans>Data up to {until}.</Trans>}
    </span>
  )
}

export function SupportSummary({
  now,
  before,
  built,
  open,
}: {
  now: ReportValues | undefined
  before: ReportValues | undefined
  built?: string
  open: boolean
}) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (s: number) => formatSpan(s, i18n.locale)
  const count = (n: number) => number.format(n)
  const figures: Figure[] = [
    { key: "opened", label: t`Came in`, get: (v) => v?.opened ?? 0, show: count },
    { key: "closed", label: t`Finished`, get: (v) => v?.closed ?? 0, show: count },
    { key: "replies", label: t`Replies`, get: (v) => v?.replies ?? 0, show: count },
    {
      key: "first90",
      label: t`First reply, 90th percentile`,
      get: (v) => v?.first_reply_p90_seconds,
      show: span,
      goodDown: true,
    },
    { key: "resolution", label: t`Resolved in`, get: (v) => v?.resolution_median_seconds, show: span, goodDown: true },
    { key: "reopened", label: t`Reopened`, get: (v) => v?.reopened ?? 0, show: count, goodDown: true },
    { key: "sla", label: t`SLA met`, get: slaShare, show: percent.format, points: true },
    { key: "rating", label: t`Satisfied`, get: ratingShare, show: percent.format, points: true },
  ]
  const first = now?.first_reply_median_seconds
  const earlier = before?.first_reply_median_seconds
  const shown = figures.filter((f) => !now || f.get(now) !== undefined)
  return (
    <Card footer={<DataNote built={built} open={open} />}>
      <div className="grid gap-x-10 gap-y-5 p-4 sm:px-[18px] lg:grid-cols-[minmax(0,13rem)_1fr]">
        <div className="flex flex-col justify-center gap-1">
          <span className="text-[13px] text-muted-foreground">
            <Trans>First reply, median</Trans>
          </span>
          {!now ? (
            <Skeleton className="h-12 w-28" />
          ) : (
            <span className="text-5xl leading-tight font-medium tracking-tight tabular-nums">
              {first === undefined ? "—" : span(first)}
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            <Delta now={first} before={earlier} goodDown />
            {earlier !== undefined && <Trans>previous period {span(earlier)}</Trans>}
          </span>
        </div>
        <dl className="grid content-center gap-x-10 sm:grid-cols-2">
          {shown.map((f) => {
            const value = f.get(now)
            return (
              <div
                key={f.key}
                className="flex items-baseline gap-3 border-b py-2 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
              >
                <dt className="min-w-0 flex-1 text-sm">{f.label}</dt>
                <dd className="flex items-baseline gap-2">
                  {!now ? (
                    <Skeleton className="h-4 w-10" />
                  ) : (
                    <>
                      <span className="font-medium tabular-nums">{value === undefined ? "—" : f.show(value)}</span>
                      <span className="w-16 text-end">
                        <Delta now={value} before={f.get(before)} points={f.points} goodDown={f.goodDown} />
                      </span>
                    </>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    </Card>
  )
}
