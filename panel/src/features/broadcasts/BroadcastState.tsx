import { useLingui } from "@lingui/react/macro"

import { Pill, type PillTone } from "@/components/Pill"
import { Progress } from "@/components/ui/progress"
import { progressOf, useStateName } from "@/features/broadcasts/state"
import type { Broadcast, BroadcastState as State } from "@/lib/api"

const TONE: Record<State, PillTone> = {
  draft: "neutral",
  scheduled: "info",
  preparing: "brand",
  sending: "brand",
  active: "good",
  paused: "warn",
  sent: "good",
  cancelled: "neutral",
  failed: "bad",
}

export function BroadcastState({ b }: { b: Pick<Broadcast, "state" | "kind"> }) {
  const name = useStateName()
  return <Pill tone={TONE[b.state]}>{name(b)}</Pill>
}

export function BroadcastProgress({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const { done, total } = progressOf(b)
  return <Progress aria-label={t`Progress`} value={total === 0 ? null : Math.min(100, (done / total) * 100)} />
}
