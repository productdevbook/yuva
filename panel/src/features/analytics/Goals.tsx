import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, TargetIcon } from "lucide-react"
import { useSearchParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SelectList } from "@/components/SelectList"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { useCurrentProperty } from "@/features/analytics/current"
import { GoalDetail } from "@/features/analytics/GoalDetail"
import { GoalDialog } from "@/features/analytics/GoalDialog"
import { useGoalText } from "@/features/analytics/goalText"
import { useAnalytics, useDeleteGoal, useGoals, useGoalTotals, useShare } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { RevenueAmounts } from "@/features/analytics/Revenue"
import { grainFor, scopeOf, useView } from "@/features/analytics/state"
import { formatMetric, num, useAnalyticsText } from "@/features/analytics/text"
import type { AnalyticsGoal } from "@/lib/api"
import { Card } from "@/features/reports/Card"
import { useOptionalSession } from "@/lib/session"
import { cn } from "@/lib/utils"

function GoalSpark({ goal }: { goal: AnalyticsGoal }) {
  const property = useCurrentProperty()
  const { view } = useView()
  const q = useAnalytics(property.id, {
    metrics: ["conversions"],
    dimensions: [grainFor(view.range, "conversions")],
    range: view.range,
    ...scopeOf(view),
    goal_id: goal.id,
  })
  return <Spark data={(q.data?.rows ?? []).map((r) => num(r.metrics, "conversions") ?? 0)} className="max-md:hidden" />
}

function GoalList({ goals, onPick }: { goals: AnalyticsGoal[]; onPick: (id: string) => void }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const describe = useGoalText()
  const property = useCurrentProperty()
  const canManage = !!useOptionalSession()?.canManage
  const { view } = useView()
  const totals = useGoalTotals(property.id, goals, { range: view.range, ...scopeOf(view) })
  const remove = useDeleteGoal(property.id)
  return (
    <>
      <QueryProblem error={totals.error} />
      <SelectList
        label={t`Goals`}
        onOpen={onPick}
        remove={
          canManage
            ? {
                description: <Trans>Their numbers are deleted too. This cannot be undone.</Trans>,
                run: (id) => remove.mutateAsync(id),
              }
            : undefined
        }
        rows={goals.map((g) => {
          const m = totals.data?.get(g.id)
          return {
            id: g.id,
            name: g.name,
            text: describe(g),
            end: (
              <>
                <GoalSpark goal={g} />
                {m && (
                  <span className="flex w-24 shrink-0 flex-col text-end tabular-nums">
                    <span className="font-medium" title={text.metricHelp.conversions}>
                      {formatMetric("conversions", num(m, "conversions"), i18n.locale)}
                    </span>
                    <span className="text-muted-foreground" title={text.metricHelp.conversion_rate}>
                      {formatMetric("conversion_rate", num(m, "conversion_rate"), i18n.locale)}
                    </span>
                    <RevenueAmounts revenue={m.revenue} />
                  </span>
                )}
              </>
            ),
          }
        })}
      />
    </>
  )
}

export function Goals() {
  const { t } = useLingui()
  const canManage = !!useOptionalSession()?.canManage
  const share = useShare()
  const property = useCurrentProperty()
  const goals = useGoals(property.id)
  const [params, setParams] = useSearchParams()
  const pick = (id: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (id) next.set("goal", id)
      else next.delete("goal")
      return next
    })
  if (goals.isPending) return <RowSkeletons count={4} />
  if (goals.error) return <ListError error={goals.error} onRetry={() => void goals.refetch()} />
  const asked = params.get("goal")
  const picked = goals.data.find((g) => g.id === asked)
  const shown = picked ?? goals.data[0]
  const add = canManage && (
    <Button onClick={() => pick("new")} className="self-start">
      <PlusIcon data-icon="inline-start" />
      <Trans>New goal</Trans>
    </Button>
  )
  return (
    <section aria-label={t`Goals`} className="flex flex-col gap-3">
      {goals.data.length === 0 ? (
        <EmptyPage
          icon={<TargetIcon />}
          title={<Trans>No goals yet</Trans>}
          text={
            canManage ? (
              <Trans>
                A goal counts the visitors who view a page, send an event or scroll far enough, and the revenue they
                bring.
              </Trans>
            ) : (
              !share && <Trans>Owners and admins make goals. They show up here with their conversions.</Trans>
            )
          }
          action={add}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-6">
          <div className={cn("flex min-w-0 flex-col gap-3", picked && "max-lg:hidden")}>
            {add}
            <Card
              title={<Trans>All goals</Trans>}
              note={goals.data.length}
              footer={<Trans>Owners and admins make goals. The rate is conversions per 100 visitors.</Trans>}
            >
              <div className="[&_ul]:rounded-none [&_ul]:border-x-0 [&_ul]:border-b-0">
                <GoalList goals={goals.data} onPick={pick} />
              </div>
            </Card>
          </div>
          {shown && (
            <div className={cn("min-w-0", !picked && "max-lg:hidden")}>
              <GoalDetail key={shown.id} goal={shown} onBack={() => pick(null)} />
            </div>
          )}
        </div>
      )}
      {canManage && asked === "new" && <GoalDialog onClose={() => pick(null)} />}
    </section>
  )
}
