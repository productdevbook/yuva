import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card } from "@/features/reports/Card"
import { EditTargets } from "@/features/reports/targets/EditTargets"
import {
  actualOf,
  goalOf,
  isShare,
  meets,
  TARGET_METRICS,
  useGoalText,
  type ReportTarget,
  type TargetMetric,
} from "@/features/reports/targets/targets"
import type { ReportValues } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

type Item = { metric: TargetMetric; goal: number; actual?: number; ok?: boolean }

function Meter({ item }: { item: Item }) {
  const { metric, goal, actual } = item
  const scale = isShare(metric) ? 1 : Math.max(actual ?? 0, goal) * 1.25
  const fill = actual === undefined ? 0 : Math.min(1, actual / scale)
  return (
    <span aria-hidden className="relative block h-1.5 rounded-full bg-muted">
      <span
        className={cn("absolute inset-y-0 start-0 rounded-full", item.ok === false ? "bg-late" : "bg-chart-1")}
        style={{ width: `${fill * 100}%` }}
      />
      <span
        className="absolute -inset-y-1 w-0.5 bg-foreground"
        style={{ insetInlineStart: `${(goal / scale) * 100}%` }}
      />
    </span>
  )
}

function Target({ item }: { item: Item }) {
  const text = useGoalText()
  const { metric, goal, actual, ok } = item
  const gap = actual === undefined || ok ? undefined : Math.abs(actual - goal)
  const gapText = gap === undefined || isShare(metric) ? "" : text.value(metric, gap)
  const points = gap !== undefined && isShare(metric) ? Math.max(1, Math.round(gap * 100)) : 0
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{text.names[metric]}</span>
        {ok === undefined ? (
          <span className="text-xs text-muted-foreground">
            <Trans>Not measured</Trans>
          </span>
        ) : ok ? (
          <span className="flex items-center gap-1 text-xs text-good">
            <CheckIcon className="size-3.5" />
            <Trans>On track</Trans>
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs text-late">
            <XIcon className="size-3.5" />
            <Trans>Missed</Trans>
          </span>
        )}
      </span>
      <Meter item={item} />
      <span className="flex items-baseline gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {actual !== undefined && <b className="font-medium text-foreground">{text.value(metric, actual)}</b>}
          {actual !== undefined && " · "}
          {text.bound(metric, goal)}
        </span>
        {gapText && (
          <span className="shrink-0">
            <Trans>{gapText} over</Trans>
          </span>
        )}
        {points > 0 && (
          <span className="shrink-0">
            <Plural value={points} one="# point short" other="# points short" />
          </span>
        )}
      </span>
    </li>
  )
}

export function TargetsCard({
  targets,
  totals,
  product,
}: {
  targets?: ReportTarget[]
  totals?: ReportValues
  product: string
}) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const number = new Intl.NumberFormat(i18n.locale)
  if (!targets || !totals) return null
  const items: Item[] = TARGET_METRICS.flatMap((metric) => {
    const goal = goalOf(targets, metric)
    if (goal === undefined) return []
    const actual = actualOf(metric, totals)
    return [{ metric, goal, actual, ok: actual === undefined ? undefined : meets(metric, actual, goal) }]
  })
  const edit = (
    <EditTargets product={product}>
      <Button variant="ghost" size="sm">
        {items.length ? <Trans>Edit</Trans> : <Trans>Set targets</Trans>}
      </Button>
    </EditTargets>
  )
  if (items.length === 0) {
    if (!canManage) return null
    return (
      <Card title={<Trans>Targets</Trans>} actions={edit}>
        <p className="px-4 pb-4 text-[13px] text-muted-foreground sm:px-[18px]">
          <Trans>
            Set a target for first reply, resolution, SLA or satisfaction, and the reports mark what misses it.
          </Trans>
        </p>
      </Card>
    )
  }
  const good = items.filter((x) => x.ok).length
  const bad = items.filter((x) => x.ok === false).length
  const goodN = number.format(good)
  const badN = number.format(bad)
  const own = targets.some((x) => x.inbox_id)
  return (
    <Card
      title={<Trans>Targets</Trans>}
      actions={
        <>
          <span className="text-[13px] text-muted-foreground">
            {bad > 0 ? (
              <Trans>
                {goodN} on track, {badN} missed
              </Trans>
            ) : (
              <Trans>{goodN} on track</Trans>
            )}
          </span>
          {edit}
        </>
      }
      footer={
        own ? (
          <Trans>This product has targets of its own; the others come from the targets for all products.</Trans>
        ) : (
          <Trans>The targets apply to all products; a product can have its own. The line marks the target.</Trans>
        )
      }
    >
      <ul className="grid gap-x-6 gap-y-4 px-4 pb-4 sm:grid-cols-2 sm:px-[18px] xl:grid-cols-4">
        {items.map((item) => (
          <Target key={item.metric} item={item} />
        ))}
      </ul>
    </Card>
  )
}
