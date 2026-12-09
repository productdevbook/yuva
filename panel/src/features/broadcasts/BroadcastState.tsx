import { useLingui } from "@lingui/react/macro"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { progressOf, useStateName } from "@/features/broadcasts/state"
import type { Broadcast, BroadcastState as State } from "@/lib/api"
import { cn } from "@/lib/utils"

const DOT: Record<State, string> = {
  draft: "bg-warn",
  scheduled: "bg-chart-1",
  preparing: "bg-teal-600",
  sending: "bg-teal-600",
  active: "bg-good",
  paused: "bg-late",
  sent: "bg-good",
  cancelled: "bg-muted-foreground",
  failed: "bg-late",
}

export function BroadcastState({ b }: { b: Pick<Broadcast, "state" | "kind"> }) {
  const name = useStateName()
  return (
    <Badge variant="outline">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[b.state])} />
      {name(b)}
    </Badge>
  )
}

export function BroadcastProgress({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const { done, total } = progressOf(b)
  return <Progress aria-label={t`Progress`} value={total === 0 ? null : Math.min(100, (done / total) * 100)} />
}
