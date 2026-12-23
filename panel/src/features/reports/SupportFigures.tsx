import { Trans, useLingui } from "@lingui/react/macro"

import { FigureBars, type FigureBar } from "@/components/FigureBars"
import { FigureCard, type Figure } from "@/components/FigureCard"
import { beforeIn, useBucketNames } from "@/features/reports/bucket"
import { Delta } from "@/features/reports/Delta"
import { createdSince, dayStart, daysBetween, useRecentConversations, useReport } from "@/features/reports/data"
import { ratingShare, slaCounts, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { goalOf } from "@/features/reports/targets/targets"
import { useNow } from "@/hooks/use-now"
import type { ReportValues } from "@/lib/api"
import { formatDateTime, formatSpan } from "@/lib/format"
import { openBucket } from "@/lib/openBucket"

const KEYS = ["opened", "closed", "first", "sla", "rating", "replies", "resolution", "reopened"] as const
type Key = (typeof KEYS)[number]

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

function HourBars({ product, table, label }: { product: string; table: boolean; label: string }) {
  const { t, i18n } = useLingui()
  const now = new Date(useNow(60_000))
  const since = dayStart(0, now).toISOString()
  const recent = useRecentConversations(since, product)
  const names = useBucketNames("hour")
  const number = new Intl.NumberFormat(i18n.locale)
  const hours = createdSince(recent.data?.items ?? [], since).map((c) => new Date(c.created_at!).getHours())
  const from = Math.min(8, ...hours)
  const to = Math.max(now.getHours(), from + 5)
  const bars = Array.from({ length: to - from + 1 }, (_, i) => {
    const at = new Date(now)
    at.setHours(from + i, 0, 0, 0)
    const n = hours.filter((h) => h === from + i).length
    const iso = at.toISOString()
    return {
      key: iso,
      label: names.label(iso),
      title: names.title(iso),
      value: n,
      shown: number.format(n),
      partial: from + i === now.getHours(),
    }
  })
  return (
    <FigureBars
      label={label}
      bars={bars}
      table={table}
      loading={recent.isPending}
      heads={[t`Time`, label]}
      empty={<Trans>Nothing was measured in this period.</Trans>}
    />
  )
}

export function SupportFigures({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const { get, set, query, previous, valid, preset, product, range } = period
  const report = useReport(query, valid)
  const before = useReport({ ...previous, granularity: query.granularity }, valid)
  const totals = useReport(previous, valid)
  const now = report.data?.totals
  const was = totals.data?.totals
  const days = daysBetween(range.from, range.to)
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (s?: number) => (s === undefined ? "—" : formatSpan(s, i18n.locale))
  const count = (n?: number) => (n === undefined ? "—" : number.format(n))
  const share = (n?: number) => (n === undefined ? "—" : percent.format(n))
  const asked = get("chart")
  const picked: Key = asked === "conversations" ? "opened" : (KEYS.find((k) => k === asked) ?? "opened")
  const defs: Record<
    Key,
    {
      label: string
      get: (v?: ReportValues) => number | undefined
      show: (n?: number) => string
      goodDown?: boolean
      points?: boolean
    }
  > = {
    opened: { label: t`Came in`, get: (v) => v && (v.opened ?? 0), show: count },
    closed: { label: t`Finished`, get: (v) => v && (v.closed ?? 0), show: count },
    replies: { label: t`Replies`, get: (v) => v && (v.replies ?? 0), show: count },
    first: { label: t`First reply, median`, get: (v) => v?.first_reply_median_seconds, show: span, goodDown: true },
    resolution: { label: t`Resolved in`, get: (v) => v?.resolution_median_seconds, show: span, goodDown: true },
    reopened: { label: t`Reopened`, get: (v) => v && (v.reopened ?? 0), show: count, goodDown: true },
    sla: { label: t`On time`, get: slaShare, show: share, points: true },
    rating: { label: t`Satisfied`, get: ratingShare, show: share, points: true },
  }
  const earlier = (k: Key) => {
    const v = defs[k].get(was)
    return v === undefined ? undefined : beforeIn(days, defs[k].show(v))
  }
  const sla = slaCounts(now)
  const notes: Record<Key, React.ReactNode> = {
    opened: earlier("opened"),
    closed: earlier("closed"),
    replies: earlier("replies"),
    first: (
      <>
        {earlier("first")}
        {now?.first_reply_p90_seconds !== undefined && (
          <span className="block">{t`slowest 10%: ${span(now.first_reply_p90_seconds)}`}</span>
        )}
      </>
    ),
    resolution: earlier("resolution"),
    reopened: earlier("reopened"),
    sla:
      sla.met + sla.breached > 0 &&
      t`breached ${number.format(sla.breached)} times, before ${number.format(slaCounts(was).breached)}`,
    rating:
      ratingShare(now) !== undefined &&
      t`${number.format(now?.ratings?.good ?? 0)} good, ${number.format(now?.ratings?.bad ?? 0)} bad`,
  }
  const figures: Figure[] = KEYS.filter((k) => !now || k === "opened" || defs[k].get(now) !== undefined).map((k) => ({
    key: k,
    label: defs[k].label,
    value: defs[k].show(defs[k].get(now)),
    note: notes[k],
    delta: (
      <Delta now={defs[k].get(now)} before={defs[k].get(was)} goodDown={defs[k].goodDown} points={defs[k].points} />
    ),
  }))
  const hourly = preset === "today" && picked === "opened"
  const names = useBucketNames(query.granularity)
  const series = report.data?.series ?? []
  const old = before.data?.series ?? []
  const { partial } = openBucket(
    series.map((s) => s.start),
    query.granularity
  )
  const def = defs[picked]
  const bars: FigureBar[] = series.map(({ start, values }, i) => {
    const value = def.get(values)
    const prior = def.get(old[i]?.values)
    return {
      key: start,
      label: names.label(start),
      title: names.title(start),
      value,
      shown: value === undefined ? t`None` : def.show(value),
      partial: start === partial,
      more: old.length > 0 ? [prior === undefined ? t`None` : def.show(prior)] : undefined,
    }
  })
  const goal =
    picked === "first"
      ? goalOf(report.data?.targets, "first_reply_median")
      : picked === "resolution"
        ? goalOf(report.data?.targets, "resolution_median")
        : undefined
  const goalText = goal === undefined ? "" : formatSpan(goal, i18n.locale)
  return (
    <FigureCard
      label={t`Figures`}
      figures={figures}
      picked={picked}
      onPick={(k) => set({ chart: k === "opened" ? "" : k })}
      loading={!now}
      note={
        <>
          {(hourly || bars.some((b) => b.partial)) && <Trans>The hatched bar is not complete yet.</Trans>}{" "}
          <DataNote built={report.data?.built_until} open={false} />
        </>
      }
    >
      {(table) =>
        hourly ? (
          <HourBars product={product} table={table} label={def.label} />
        ) : (
          <FigureBars
            label={def.label}
            bars={bars}
            table={table}
            loading={!report.data}
            heads={[t`Time`, def.label, ...(old.length > 0 ? [t`Previous period`] : [])]}
            empty={<Trans>Nothing was measured in this period.</Trans>}
            target={goal === undefined ? undefined : { value: goal, label: t`Target ${goalText}` }}
          />
        )
      }
    </FigureCard>
  )
}
