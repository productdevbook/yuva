import { Trans, useLingui } from "@lingui/react/macro"

import { useSlaNow, useSlaText } from "@/components/common/SlaBadge"
import { formatDateTime, formatDuration, formatRelative } from "@/components/common/text"
import type { ConversationSla, ConversationSlaTarget, SlaTargetName } from "@/lib/api"
import { targetState } from "@/lib/sla"
import { cn } from "@/lib/utils"

function useTargetText(): Record<SlaTargetName, string> {
  const { t } = useLingui()
  return { first_reply: t`First reply`, next_reply: t`Next reply`, resolution: t`Resolution` }
}

function TargetDetail({ target, state, now }: { target: ConversationSlaTarget; state: string; now: number }) {
  const { i18n } = useLingui()
  const when = (iso: string) => formatRelative(iso, i18n.locale, now)
  if (state === "met" && target.met_at) {
    const at = when(target.met_at)
    return <Trans>Met {at}</Trans>
  }
  if (state === "breached" && target.met_at) {
    const at = formatDateTime(target.met_at, i18n.locale)
    return <Trans>Breached, met late at {at}</Trans>
  }
  if (state === "breached" && target.due_at) {
    const at = when(target.due_at)
    return <Trans>Was due {at}</Trans>
  }
  if (state === "paused" && target.remaining_seconds !== undefined) {
    const left = formatDuration(target.remaining_seconds, i18n.locale)
    return <Trans>{left} left when it resumes</Trans>
  }
  if (target.due_at && (state === "on_track" || state === "due_soon")) {
    const at = when(target.due_at)
    return <Trans>Due {at}</Trans>
  }
  if (state === "stopped") return <Trans>Closed before a reply</Trans>
  return null
}

export default function SlaTargets({ sla }: { sla: ConversationSla }) {
  const text = useSlaText()
  const names = useTargetText()
  const { now, policy } = useSlaNow(sla)
  const policyName = policy?.name
  return (
    <div className="flex flex-col gap-3 text-body" data-testid="sla-popover">
      <p className="m-0 font-medium">{policy ? <Trans>SLA · {policyName}</Trans> : <Trans>SLA</Trans>}</p>
      {sla.targets.length === 0 && (
        <p className="m-0 text-muted-foreground">
          <Trans>No target has started yet.</Trans>
        </p>
      )}
      {sla.targets.map((target) => {
        const state = targetState(target, policy?.warn_minutes, now)
        return (
          <div key={target.target} data-testid="sla-target" data-state={state}>
            <p className="m-0 flex justify-between gap-3">
              <span>{names[target.target]}</span>
              <span
                className={cn(
                  "text-muted-foreground",
                  state === "breached" && "text-destructive",
                  state === "due_soon" && "text-warning"
                )}
              >
                {text[state]}
              </span>
            </p>
            <p className="m-0 text-small text-muted-foreground">
              <TargetDetail target={target} state={state} now={now} />
            </p>
          </div>
        )
      })}
    </div>
  )
}
