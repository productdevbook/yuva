import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { goalOf, useGoalText, type ReportTarget, type TargetMetric } from "@/features/reports/targets/targets"

export function Marked({ missed, children }: { missed: boolean; children: React.ReactNode }) {
  const { t } = useLingui()
  if (!missed) return children
  return (
    <span className="inline-flex items-center gap-1 text-late">
      <XIcon role="img" aria-label={t`Misses its target`} className="size-3 shrink-0" />
      {children}
    </span>
  )
}

export function TargetHead({
  head,
  sub,
  targets,
  metric,
}: {
  head: string
  sub?: string
  targets?: ReportTarget[]
  metric?: TargetMetric
}) {
  const text = useGoalText()
  const goal = metric && goalOf(targets, metric)
  const parts = [sub, goal === undefined || !metric ? undefined : text.short(metric, goal)].filter(Boolean)
  if (parts.length === 0) return head
  return (
    <span className="inline-flex flex-col leading-tight">
      {head}
      <span className="text-[11px] font-normal text-muted-foreground">{parts.join(" · ")}</span>
    </span>
  )
}
