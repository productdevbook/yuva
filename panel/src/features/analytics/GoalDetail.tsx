import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { BackButton } from "@/components/BackButton"
import { Bars } from "@/components/Bars"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Stats } from "@/components/Stats"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useCurrentProperty } from "@/features/analytics/current"
import { GoalDialog } from "@/features/analytics/GoalDialog"
import { useGoalText } from "@/features/analytics/goalText"
import { useAnalytics, useDeleteGoal, useShare } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useRevenueStats } from "@/features/analytics/Revenue"
import { RowLabel } from "@/features/analytics/RowLabel"
import { scopeOf, useView } from "@/features/analytics/state"
import { TimeChart } from "@/features/analytics/TimeChart"
import { formatCompact, formatMetric, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { change } from "@/features/overview/data"
import { ApiError, type AnalyticsFilterDimension, type AnalyticsGoal, type AnalyticsShareView } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { useOptionalSession } from "@/lib/session"

const DIMS: [AnalyticsFilterDimension, AnalyticsShareView][] = [
  ["channel", "sources"],
  ["source", "sources"],
  ["entry_page", "pages"],
  ["country", "locations"],
  ["device", "devices"],
]

function ComesFrom({ goal }: { goal: AnalyticsGoal }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const { view } = useView()
  const share = useShare()
  const dims = DIMS.filter(([, v]) => !share || share.views.includes(v)).map(([d]) => d)
  const [picked, setPicked] = useState<AnalyticsFilterDimension>("channel")
  const by = dims.includes(picked) ? picked : (dims[0] ?? "channel")
  const q = useAnalytics(
    property.id,
    {
      metrics: ["conversions", "conversion_rate"],
      dimensions: [by],
      range: view.range,
      ...scopeOf(view),
      goal_id: goal.id,
      order_by: [{ metric: "conversions", dir: "desc" }],
      limit: 10,
    },
    dims.length > 0
  )
  const rows = (q.data?.rows ?? []).filter((r) => num(r.metrics, "conversions"))
  if (dims.length === 0 || rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">
          <Trans>Where conversions come from</Trans>
        </h2>
        <div className="w-40">
          <PickSelect
            label={t`Breakdown`}
            value={by}
            options={dims.map((d) => [d, text.dimension[d]])}
            onChange={(d) => setPicked(d as AnalyticsFilterDimension)}
          />
        </div>
      </div>
      <Bars
        label={t`Where conversions come from`}
        rows={rows.map((r, i) => {
          const count = num(r.metrics, "conversions") ?? 0
          const rate = formatMetric("conversion_rate", num(r.metrics, "conversion_rate"), i18n.locale)
          return {
            key: `${r.dimensions[0] ?? ""}${i}`,
            label: <RowLabel dim={by} row={r} />,
            value: count,
            shown: `${formatCompact(count, i18n.locale)} · ${rate}`,
          }
        })}
      />
    </section>
  )
}

const KPIS: NumMetric[] = ["conversions", "conversion_rate", "completions"]

export function GoalDetail({ goal, onBack }: { goal: AnalyticsGoal; onBack: () => void }) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  const describe = useGoalText()
  const canManage = !!useOptionalSession()?.canManage
  const property = useCurrentProperty()
  const { view } = useView()
  const revenueStats = useRevenueStats()
  const remove = useDeleteGoal(property.id)
  const [confirm, dialog] = useConfirm()
  const [editing, setEditing] = useState(false)
  const q = useAnalytics(property.id, {
    metrics: [...KPIS, "revenue"],
    range: view.range,
    ...scopeOf(view),
    compare: view.compare,
    goal_id: goal.id,
  })
  const totals = q.data?.totals
  const before = q.data?.comparison?.totals
  const from = q.data?.meta.from
  const since = formatDate(`${goal.counts_from}T12:00:00Z`, i18n.locale)
  const inUse = remove.error instanceof ApiError && remove.error.code === "goal_in_use"
  return (
    <div className="flex flex-col gap-5">
      <BackButton onClick={onBack}>
        <Trans>All goals</Trans>
      </BackButton>
      <div className="flex flex-wrap items-start gap-2">
        <div className="me-auto flex min-w-0 flex-col">
          <h2 className="text-lg font-semibold">{goal.name}</h2>
          <p className="text-sm wrap-anywhere text-muted-foreground" dir="auto">
            {describe(goal)}
          </p>
        </div>
        {canManage && (
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Trans>Edit</Trans>
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                confirm({
                  title: <Trans>Delete the goal “{goal.name}”?</Trans>,
                  description: <Trans>Its numbers are deleted too. This cannot be undone.</Trans>,
                  confirm: <Trans>Delete goal</Trans>,
                  run: () => remove.mutate(goal.id, { onSuccess: onBack }),
                })
              }
            >
              <Trans>Delete</Trans>
            </Button>
          </>
        )}
      </div>
      {inUse ? (
        <Alert>
          <AlertDescription>
            <Trans>This goal is a step of a funnel. Take it out of the funnel, or delete the funnel, first.</Trans>
          </AlertDescription>
        </Alert>
      ) : (
        <ErrorAlert error={remove.error} />
      )}
      {from && from < goal.counts_from && (
        <p className="text-sm text-muted-foreground">
          <Trans>This goal has numbers from {since} on. Days before that show none.</Trans>
        </p>
      )}
      <QueryProblem error={q.error} />
      <Stats
        loading={q.isPending}
        stats={[
          ...KPIS.map((m) => ({
            key: m,
            label: text.metric[m],
            help: text.metricHelp[m],
            value: formatMetric(m, num(totals, m), i18n.locale),
            change: view.compare && change(num(totals, m), num(before, m)),
          })),
          ...revenueStats(totals?.revenue),
        ]}
      />
      <TimeChart metric="conversions" goalId={goal.id} />
      <ComesFrom goal={goal} />
      {editing && <GoalDialog goal={goal} onClose={() => setEditing(false)} />}
      {dialog}
    </div>
  )
}
