import { Trans, useLingui } from "@lingui/react/macro"

import { FigureBars, type FigureBar } from "@/components/FigureBars"
import { FigureCard, type Figure } from "@/components/FigureCard"
import { beforeIn, useBucketNames } from "@/features/reports/bucket"
import { Delta } from "@/features/reports/Delta"
import { daysBetween } from "@/features/reports/data"
import { ratingShare, slaCounts, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import type { Summary } from "@/features/reports/summary/data"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import { openBucket } from "@/lib/openBucket"

const KEYS = ["visitors", "opened", "first", "sla", "rating"] as const
type Key = (typeof KEYS)[number]

export function SummaryFigures({ s, period }: { s: Summary; period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { now, before } = s
  const days = daysBetween(period.range.from, period.range.to)
  const grain = period.query.granularity
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (x?: number) => (x === undefined ? "—" : formatSpan(x, i18n.locale))
  const count = (n?: number) => (n === undefined ? "—" : number.format(n))
  const share = (n?: number) => (n === undefined ? "—" : percent.format(n))
  const shown = KEYS.filter((k) => k !== "visitors" || s.properties.length > 0)
  const asked = period.get("chart")
  const picked: Key = shown.find((k) => k === asked) ?? shown[0]!
  const defs: Record<
    Exclude<Key, "visitors">,
    {
      label: string
      get: (v?: ReportValues) => number | undefined
      show: (n?: number) => string
      goodDown?: boolean
      points?: boolean
    }
  > = {
    opened: { label: t`Came in`, get: (v) => v && (v.opened ?? 0), show: count },
    first: { label: t`First reply, median`, get: (v) => v?.first_reply_median_seconds, show: span, goodDown: true },
    sla: { label: t`SLA met`, get: slaShare, show: share, points: true },
    rating: { label: t`Satisfied`, get: ratingShare, show: share, points: true },
  }
  const sla = slaCounts(now)
  const figures: Figure[] = shown.map((k) =>
    k === "visitors"
      ? {
          key: k,
          label: t`Visitors`,
          value: s.visitors ? number.format(s.visitors.now) : "—",
          note: s.visitors?.before !== undefined && beforeIn(days, number.format(s.visitors.before)),
          delta: <Delta now={s.visitors?.now} before={s.visitors?.before} />,
        }
      : {
          key: k,
          label: defs[k].label,
          value: defs[k].show(defs[k].get(now)),
          note:
            k === "opened" ? (
              before && beforeIn(days, count(before.opened ?? 0))
            ) : k === "first" ? (
              <>
                {before?.first_reply_median_seconds !== undefined &&
                  beforeIn(days, span(before.first_reply_median_seconds))}
                {now?.first_reply_p90_seconds !== undefined && (
                  <span className="block">{t`slowest 10%: ${span(now.first_reply_p90_seconds)}`}</span>
                )}
              </>
            ) : k === "sla" ? (
              sla.met + sla.breached > 0 &&
              t`breached ${number.format(sla.breached)} times, before ${number.format(slaCounts(before).breached)}`
            ) : (
              ratingShare(now) !== undefined &&
              t`${number.format(now?.ratings?.good ?? 0)} good, ${number.format(now?.ratings?.bad ?? 0)} bad`
            ),
          delta: (
            <Delta
              now={defs[k].get(now)}
              before={defs[k].get(before)}
              goodDown={defs[k].goodDown}
              points={defs[k].points}
            />
          ),
        }
  )
  const names = useBucketNames(grain)
  const series = s.report.data?.series ?? []
  const { partial } = openBucket(
    series.map((x) => x.start),
    grain
  )
  const label = picked === "visitors" ? t`Visitors` : defs[picked].label
  const bars: FigureBar[] = series.map(({ start, values }, i) => {
    const value = picked === "visitors" ? s.visitorDays?.[i] : defs[picked].get(values)
    const show = picked === "visitors" ? count : defs[picked].show
    return {
      key: start,
      label: names.label(start),
      title: names.title(start),
      value,
      shown: value === undefined ? t`None` : show(value),
      partial: start === partial,
    }
  })
  return (
    <FigureCard
      label={t`Figures`}
      figures={figures}
      picked={picked}
      onPick={(k) => period.set({ chart: k === shown[0] ? "" : k })}
      loading={!now || (picked === "visitors" && s.visitorsLoading)}
      note={
        <>
          {partial && <Trans>The hatched bar is not complete yet.</Trans>}{" "}
          {picked === "visitors" && grain !== "day" && (
            <Trans>Each day’s visitors are added up; someone who comes back on another day is counted again.</Trans>
          )}
        </>
      }
    >
      {(table) => (
        <FigureBars
          label={label}
          bars={bars}
          table={table}
          loading={!s.report.data || (picked === "visitors" && !s.visitorDays)}
          heads={[t`Time`, label]}
          empty={<Trans>Nothing was measured in this period.</Trans>}
        />
      )}
    </FigureCard>
  )
}
