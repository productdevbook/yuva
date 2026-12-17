import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { Suspense } from "react"
import { Link } from "@hamur/adapter-react"

import { Change } from "@/components/Change"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { change, present, rate, type Home } from "@/features/overview/data"
import { EditTargets } from "@/features/reports/targets/EditTargets"
import { goalOf, meets, useGoalText, type TargetMetric } from "@/features/reports/targets/targets"
import { formatSpan } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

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
  goal,
}: {
  label: React.ReactNode
  hint: React.ReactNode
  value: string
  delta: React.ReactNode
  trend?: number[]
  foot?: React.ReactNode
  goal?: { value: number; text: React.ReactNode; ok: boolean }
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
        {goal && (
          <span
            className={
              goal.ok ? "flex items-center gap-1.5 text-xs text-good" : "flex items-center gap-1.5 text-xs text-warn"
            }
          >
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {goal.text}
          </span>
        )}
        {foot && <span className="text-xs text-muted-foreground">{foot}</span>}
      </div>
      {trend && <Spark data={trend} target={goal?.value} className="h-8 w-28 text-muted-foreground" />}
    </div>
  )
}

function useGoals(home: Home) {
  const text = useGoalText()
  return (metric: TargetMetric, actual: number | undefined) => {
    const value = goalOf(home.targets, metric)
    if (value === undefined || actual === undefined) return undefined
    const ok = meets(metric, actual, value)
    const shown = text.value(metric, value)
    const points = Math.max(1, Math.round(Math.abs(value - actual) * 100))
    const time = metric === "first_reply_median"
    return {
      value,
      ok,
      text: time ? (
        ok ? (
          <Trans>Target {shown}, under it</Trans>
        ) : (
          <Trans>Target {shown}, over it</Trans>
        )
      ) : ok ? (
        <Trans>Target {shown}, above it</Trans>
      ) : (
        <Trans>
          Target {shown}, <Plural value={points} one="# point behind" other="# points behind" />
        </Trans>
      ),
    }
  }
}

export function Trend({ home, productId = "" }: { home: Home; productId?: string }) {
  const { i18n } = useLingui()
  const goal = useGoals(home)
  const { canManage } = useSession()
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
          {(canManage || !!home.targets?.length) && (
            <div className="flex min-h-10 items-center gap-2 border-b px-4 text-xs text-muted-foreground">
              <span className="flex-1">
                <Trans>Targets</Trans>
              </span>
              <EditTargets product={productId}>
                <Button variant="ghost" size="sm" className="-me-2 text-xs">
                  {home.targets?.length ? <Trans>Edit targets</Trans> : <Trans>Set targets</Trans>}
                </Button>
              </EditTargets>
            </div>
          )}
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
              goal={goal("first_reply_median", reply)}
            />
          )}
          {onTime !== undefined && (
            <Measure
              label={<Trans>Replies on time</Trans>}
              hint={<Trans>share of targets met</Trans>}
              value={percent.format(onTime)}
              delta={<Points value={onTimePoints} />}
              goal={goal("sla_met_share", onTime)}
              foot={
                <Trans>
                  {number.format(activity.sla_met)} met · {number.format(activity.sla_breached)} missed
                </Trans>
              }
            />
          )}
          {happy !== undefined && (
            <Measure
              label={<Trans>Satisfaction</Trans>}
              hint={<Trans>share of good ratings</Trans>}
              value={percent.format(happy)}
              delta={<Points value={points} />}
              trend={present(activity.days.map(rate))}
              goal={goal("good_rating_share", happy)}
              foot={
                <Trans>
                  {number.format(activity.good)} good · {number.format(activity.bad)} bad
                </Trans>
              }
            />
          )}
        </div>
      </div>
    </section>
  )
}
