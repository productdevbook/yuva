import { Trans } from "@lingui/react/macro"
import { CheckIcon, XIcon } from "lucide-react"

import { goalOf, meets, useGoalText, type ReportTarget, type TargetMetric } from "@/features/reports/targets/targets"

export function GoalNote({
  targets,
  metric,
  actual,
}: {
  targets?: ReportTarget[]
  metric: TargetMetric
  actual?: number
}) {
  const text = useGoalText()
  const goal = goalOf(targets, metric)
  if (goal === undefined) return null
  const ok = actual === undefined ? undefined : meets(metric, actual, goal)
  const heading = text.heading(metric, goal)
  return (
    <>
      <span className="text-muted-foreground">{heading}</span>
      {ok === true && (
        <span className="inline-flex items-center gap-1 font-medium text-good">
          <CheckIcon />
          <Trans>On track</Trans>
        </span>
      )}
      {ok === false && (
        <span className="inline-flex items-center gap-1 font-medium text-late">
          <XIcon />
          <Trans>Missed</Trans>
        </span>
      )}
    </>
  )
}
