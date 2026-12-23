import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Box, BoxBody } from "@/components/Box"
import { Skeleton } from "@/components/ui/skeleton"
import { dayKey, dayStart, useReport, useReportHours } from "@/features/reports/data"
import { formatSpan } from "@/lib/format"
import { useMinute } from "@/lib/sla"

const W = 600
const H = 150

function weekday(d: Date) {
  return d.getDay() === 0 ? 7 : d.getDay()
}

function running(counts: number[], upTo: number) {
  let sum = 0
  return counts.slice(0, upTo + 1).map((n) => (sum += n))
}

function line(points: number[], top: number, last = points.length - 1) {
  return points.map((v, i) => `${i ? "L" : "M"}${(Math.min(i, last) * W) / 24} ${H - (v * (H - 10)) / top}`).join(" ")
}

function Chart({ today, yesterday, at, label }: { today: number[]; yesterday: number[]; at: number; label: string }) {
  const { i18n } = useLingui()
  const top = Math.max(1, ...today, ...yesterday)
  const now = line([0, ...today], top, at)
  const before = line([0, ...yesterday], top)
  const end = (at * W) / 24
  const hours = [0, 6, 12, 18].map((h) =>
    new Intl.DateTimeFormat(i18n.locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
      new Date(2000, 0, 1, h)
    )
  )
  const midnight = new Intl.DateTimeFormat(i18n.locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h24",
  }).format(new Date(2000, 0, 2, 0))
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-40" role="img" aria-label={label}>
        <line x1="0" y1={H} x2={W} y2={H} stroke="var(--c)" vectorEffect="non-scaling-stroke" />
        <path
          d={before}
          fill="none"
          stroke="var(--c2)"
          strokeWidth="2"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        <path d={`${now} L${end} ${H} L0 ${H} Z`} fill="var(--acz)" stroke="none" />
        <path d={now} fill="none" stroke="var(--b)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div aria-hidden className="y-clabels px-0">
        {[...hours, midnight].map((h, i) => (
          <span key={i} className="first:text-start last:text-end">
            {h}
          </span>
        ))}
      </div>
    </>
  )
}

function Before({ value }: { value: string }) {
  return <Trans>yesterday {value}</Trans>
}

function Measure({ label, value, foot }: { label: React.ReactNode; value: string; foot: React.ReactNode }) {
  return (
    <div>
      <dt className="y-s13 y-q">{label}</dt>
      <dd className="y-s16 y-b6">{value}</dd>
      <dd className="y-s12 y-q">{foot}</dd>
    </div>
  )
}

function useRange(now: Date) {
  const today = dayKey(dayStart(0, now))
  const yesterday = dayKey(dayStart(1, now))
  return { today, yesterday, range: { from: yesterday, to: today, granularity: "day" as const } }
}

export function useTodayReport() {
  const { today, range } = useRange(new Date(useMinute()))
  const report = useReport({ ...range, group_by: "member", metrics: ["opened", "closed", "replies", "first_reply"] })
  return { data: report.data, day: today }
}

export function Today() {
  const { t, i18n } = useLingui()
  const now = new Date(useMinute())
  const { today, yesterday, range } = useRange(now)
  const report = useReport({ ...range, group_by: "member", metrics: ["opened", "closed", "replies", "first_reply"] })
  const hours = useReportHours(range)
  const number = (n = 0) => i18n.number(n)
  const span = (s?: number) => (s === undefined ? "–" : formatSpan(s, i18n.locale))
  if (!report.data || !hours.data)
    return (
      <Box label={t`Today`}>
        <BoxBody>
          <Skeleton className="h-64 w-full" />
        </BoxBody>
      </Box>
    )
  const at = (key: string) => report.data.series.find((p) => p.start.slice(0, 10) === key)?.values ?? {}
  const day = at(today)
  const before = at(yesterday)
  const perHour = (day: Date) => {
    const cells = hours.data.cells.filter((c) => c.weekday === weekday(day))
    return Array.from({ length: 24 }, (_, h) => cells.find((c) => c.hour === h)?.opened ?? 0)
  }
  const hour = now.getHours()
  const todayLine = running(perHour(dayStart(0, now)), hour)
  const yesterdayLine = running(perHour(dayStart(1, now)), 23)
  const opened = day.opened ?? 0
  const openedBefore = yesterdayLine[hour] ?? 0
  const openedYesterday = before.opened ?? 0
  const people = (report.data.groups ?? []).filter(
    (g) => g.key && (g.series.find((p) => p.start.slice(0, 10) === today)?.values.replies ?? 0) > 0
  ).length
  const shownOpened = number(opened)
  const shownBefore = number(openedBefore)
  const shownYesterday = number(openedYesterday)
  return (
    <Box label={t`Today`}>
      <div className="y-cb flex flex-wrap items-end gap-8">
        <div>
          <p className="y-q">
            <Trans>Today, so far</Trans>
          </p>
          <p className="y-big">{shownOpened}</p>
          <p>
            <Trans>new conversations · yesterday at this time {shownBefore}</Trans>
          </p>
        </div>
        <dl className="y-row y-wrap ms-auto gap-8">
          <Measure
            label={<Trans>Finished</Trans>}
            value={number(day.closed)}
            foot={<Before value={number(before.closed)} />}
          />
          <Measure
            label={<Trans>First reply, median</Trans>}
            value={span(day.first_reply_median_seconds)}
            foot={<Before value={span(before.first_reply_median_seconds)} />}
          />
          <Measure
            label={<Trans>Replies sent</Trans>}
            value={number(day.replies)}
            foot={<Plural value={people} _0="nobody yet" one="from # person" other="from # people" />}
          />
        </dl>
      </div>
      <div className="y-chart pt-0" data-slot="chart">
        <Chart
          today={todayLine}
          yesterday={yesterdayLine}
          at={hour + now.getMinutes() / 60}
          label={t`New conversations by hour, added up: today ${shownOpened}, yesterday at this time ${shownBefore}, yesterday in total ${shownYesterday}`}
        />
        <div className="y-legend y-mt8 flex-wrap">
          <span>
            <i aria-hidden />
            <Trans>Today</Trans>
          </span>
          <span>
            <i aria-hidden className="y-y" />
            <Trans>Yesterday, {shownYesterday} in total</Trans>
          </span>
          <Link to="/reports" className="y-lk ms-auto">
            <Trans>Support report</Trans>
          </Link>
        </div>
      </div>
    </Box>
  )
}
