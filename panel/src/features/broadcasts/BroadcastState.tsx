import { useLingui } from "@lingui/react/macro"
import {
  CalendarClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CirclePauseIcon,
  CircleSlashIcon,
  PencilLineIcon,
  SendIcon,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { progressOf, useStateName } from "@/features/broadcasts/state"
import type { Broadcast, BroadcastState as State } from "@/lib/api"

const LOOK: Record<State, [icon: LucideIcon, color?: string]> = {
  draft: [PencilLineIcon],
  scheduled: [CalendarClockIcon],
  preparing: [SendIcon],
  sending: [SendIcon],
  active: [CircleCheckIcon, "text-good"],
  paused: [CirclePauseIcon, "text-warn"],
  sent: [CircleCheckIcon, "text-good"],
  cancelled: [CircleSlashIcon],
  failed: [CircleAlertIcon, "text-late"],
}

export function BroadcastState({ b }: { b: Pick<Broadcast, "state" | "kind"> }) {
  const name = useStateName()
  const [Icon, color] = LOOK[b.state]
  return (
    <Badge variant="outline">
      <Icon className={color} />
      {name(b)}
    </Badge>
  )
}

export function BroadcastProgress({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const { done, total } = progressOf(b)
  return <Progress aria-label={t`Progress`} value={total === 0 ? null : Math.min(100, (done / total) * 100)} />
}
