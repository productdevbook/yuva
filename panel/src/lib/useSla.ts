import { useLingui } from "@lingui/react/macro"

import type { ConversationSla, SlaState, SlaTargetState } from "@/lib/api"
import { slaState, useMinute } from "@/lib/sla"
import { useSlaPolicies } from "@/lib/workspace"

export function useSlaText(): Record<SlaState | SlaTargetState, string> {
  const { t } = useLingui()
  return {
    on_track: t`On track`,
    due_soon: t`Due soon`,
    breached: t`Breached`,
    met: t`Met`,
    paused: t`Paused`,
    stopped: t`Stopped`,
  }
}

export function useSlaNow(sla: ConversationSla | undefined) {
  const now = useMinute()
  const policy = useSlaPolicies().data?.find((p) => p.id === sla?.policy_id)
  return { now, policy, state: sla ? slaState(sla, policy, now) : undefined }
}
