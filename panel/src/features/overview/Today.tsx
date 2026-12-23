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
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block h-40 w-full overflow-visible"
        role="img"
        aria-label={label}
      >
        <line x1="0" y1={H} x2={W} y2={H} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
        <path
          d={before}
          fill="none"
          stroke="var(--line-strong)"
          strokeWidth="2"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        <path d={`${now} L${end} ${H} L0 ${H} Z`} fill="var(--brand-tint)" stroke="none" />
        <path d={now} fill="none" stroke="var(--brand)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div aria-hidden className="flex gap-2 pt-1 text-xs text-ink-quiet tabular-nums">
        {[...hours, midnight].map((h, i) => (
          <span key={i} className="min-w-0 flex-1 text-center first:text-start last:text-end">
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
    <div className="flex flex-col">
      <dt className="text-[13px] text-ink-quiet">{label}</dt>
      <dd className="text-base leading-[22px] font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-ink-quiet">{foot}</dd>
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
      <div className="flex flex-wrap items-end gap-8 p-4">
        <div className="flex flex-col">
          <p className="text-ink-quiet">
            <Trans>Today, so far</Trans>
          </p>
          <p className="text-5xl leading-[56px] font-semibold tracking-[-0.02em] tabular-nums max-sm:text-[32px] max-sm:leading-10">
            {shownOpened}
          </p>
          <p>
            <Trans>new conversations · yesterday at this time {shownBefore}</Trans>
          </p>
        </div>
        <dl className="ms-auto flex flex-wrap gap-8">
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
      <div className="px-4 pb-4">
        <Chart
          today={todayLine}
          yesterday={yesterdayLine}
          at={hour + now.getMinutes() / 60}
          label={t`New conversations by hour, added up: today ${shownOpened}, yesterday at this time ${shownBefore}, yesterday in total ${shownYesterday}`}
        />
        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-quiet">
          <span className="flex items-center gap-1">
            <i aria-hidden className="inline-block h-0.5 w-4 bg-brand" />
            <Trans>Today</Trans>
          </span>
          <span className="flex items-center gap-1">
            <i aria-hidden className="inline-block w-4 border-t-2 border-dashed border-line-strong" />
            <Trans>Yesterday, {shownYesterday} in total</Trans>
          </span>
          <Link to="/reports" className="ms-auto text-sm font-medium text-link hover:underline">
            <Trans>Support report</Trans>
          </Link>
        </div>
      </div>
    </Box>
  )
}
