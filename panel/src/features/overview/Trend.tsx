import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { Suspense } from "react"
import { Link } from "react-router"

import { Change } from "@/components/Change"
import { Spark } from "@/components/Spark"
import { Skeleton } from "@/components/ui/skeleton"
import { change, present, rate, type Home } from "@/features/overview/data"
import { formatSpan } from "@/lib/format"
import { lazy } from "@/lib/lazy"

const ActivityChart = lazy(() =>
  import("@/features/overview/ActivityChart").then((m) => ({ default: m.ActivityChart }))
)

function Points({ value }: { value: number }) {
  if (value === 0) return null
  return (
    <span className={value > 0 ? "text-xs font-medium text-good" : "text-xs font-medium text-late"}>
      <Plural value={Math.abs(value)} one="# point" other="# points" />
    </span>
  )
}

function Measure({
  label,
  hint,
  value,
  delta,
  trend,
  foot,
}: {
  label: React.ReactNode
  hint: React.ReactNode
  value: string
  delta: React.ReactNode
  trend?: number[]
  foot?: React.ReactNode
}) {
  return (
    <div className="flex items-end gap-4 border-b p-4 last:border-b-0">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{label}</span> {hint}
        </span>
        <span className="flex items-baseline gap-2">
          <span className="text-2xl font-medium tabular-nums">{value}</span>
          {delta}
        </span>
        {foot && <span className="text-xs text-muted-foreground">{foot}</span>}
      </div>
      {trend && <Spark data={trend} className="h-8 w-28 text-muted-foreground" />}
    </div>
  )
}

export function Trend({ home }: { home: Home }) {
  const { i18n } = useLingui()
  const { activity, period } = home
  const number = new Intl.NumberFormat(i18n.locale)
  const came = number.format(activity.conversations)
  const finished = number.format(activity.closed)
  const piled = activity.conversations - activity.closed
  const reply = activity.median_first_reply_seconds
  const happy = rate(activity)
  const happyBefore = rate(activity.previous)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  const points = happy !== undefined && happyBefore !== undefined ? Math.round((happy - happyBefore) * 100) : 0
  const onTime = rate({ good: activity.sla_met, bad: activity.sla_breached })
  const onTimeBefore = rate({ good: activity.previous.sla_met, bad: activity.previous.sla_breached })
  const onTimePoints =
    onTime !== undefined && onTimeBefore !== undefined ? Math.round((onTime - onTimeBefore) * 100) : 0
  const days = period.days
  return (
    <section className="flex flex-col overflow-hidden rounded-lg border">
      <header className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2.5 text-sm">
        <h2 className="font-medium">
          <Trans>Trend</Trans>
        </h2>
        <span className="truncate text-xs text-muted-foreground">
          <Plural value={days} one="Last # day, against the one before" other="Last # days, against the # before" />
        </span>
        <Link
          to="/reports"
          className="ms-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground max-md:-my-2 max-md:h-10"
        >
          <Trans>Support report</Trans>
          <ChevronRightIcon aria-hidden className="size-3.5 rtl:rotate-180" />
        </Link>
      </header>
      <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 p-4">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-base font-medium">
              <Trans>Are we keeping up?</Trans>
            </h3>
            <p className="text-sm text-muted-foreground">
              <Trans>
                {came} conversations came in, {finished} finished.
              </Trans>{" "}
              {piled > 0 && (
                <span className="text-warn">
                  <Plural value={piled} one="# conversation piled up." other="# conversations piled up." />
                </span>
              )}
            </p>
          </div>
          <Suspense fallback={<Skeleton className="h-60 w-full" />}>
            <ActivityChart days={activity.days} />
          </Suspense>
        </div>
        <div className="flex min-w-0 flex-col border-t lg:border-t-0 lg:border-s">
          {reply !== undefined && (
            <Measure
              label={<Trans>First reply</Trans>}
              hint={<Trans>median</Trans>}
              value={formatSpan(reply, i18n.locale)}
              delta={
                <Change
                  value={Math.round((change(reply, activity.previous.median_first_reply_seconds) ?? 0) * 100) / 100}
                  goodDown
                />
              }
              trend={present(activity.days.map((d) => d.median_first_reply_seconds))}
            />
          )}
          {happy !== undefined && (
            <Measure
              label={<Trans>Satisfaction</Trans>}
              hint={<Trans>share of good ratings</Trans>}
              value={percent.format(happy)}
              delta={<Points value={points} />}
              trend={present(activity.days.map(rate))}
              foot={
                <Trans>
                  {number.format(activity.good)} good · {number.format(activity.bad)} bad
                </Trans>
              }
            />
          )}
          {onTime !== undefined && (
            <Measure
              label={<Trans>Replies on time</Trans>}
              hint={<Trans>share of targets met</Trans>}
              value={percent.format(onTime)}
              delta={<Points value={onTimePoints} />}
              foot={
                <Trans>
                  {number.format(activity.sla_met)} met · {number.format(activity.sla_breached)} missed
                </Trans>
              }
            />
          )}
        </div>
      </div>
    </section>
  )
}
