import { Trans, useLingui } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import type { ConversationSla, ConversationSlaTarget, SlaTargetName } from "@/lib/api"
import { formatDateTime, formatDuration, formatRelative } from "@/lib/format"
import { targetState } from "@/lib/sla"
import { useSlaNow, useSlaText } from "@/lib/useSla"

function useDetail(now: number) {
  const { t, i18n } = useLingui()
  return (target: ConversationSlaTarget, state: string) => {
    const when = (iso: string) => formatRelative(iso, i18n.locale, now)
    if (state === "met" && target.met_at) {
      const at = when(target.met_at)
      return t`Met ${at}`
    }
    if (state === "breached" && target.met_at) {
      const at = formatDateTime(target.met_at, i18n.locale)
      return t`Breached, met late at ${at}`
    }
    if (state === "breached" && target.due_at) {
      const at = when(target.due_at)
      return t`Was due ${at}`
    }
    if (state === "paused" && target.remaining_seconds !== undefined) {
      const left = formatDuration(target.remaining_seconds, i18n.locale)
      return t`${left} left when it resumes`
    }
    if (target.due_at && (state === "on_track" || state === "due_soon")) {
      const at = when(target.due_at)
      return t`Due ${at}`
    }
    return state === "stopped" ? t`Closed before a reply` : ""
  }
}

function Targets({ sla }: { sla: ConversationSla }) {
  const { t } = useLingui()
  const text = useSlaText()
  const { now, policy } = useSlaNow(sla)
  const detail = useDetail(now)
  const names: Record<SlaTargetName, string> = {
    first_reply: t`First reply`,
    next_reply: t`Next reply`,
    resolution: t`Resolution`,
  }
  return (
    <Section title={<Trans>SLA targets</Trans>} part="sla">
      {sla.targets.length === 0 && (
        <p className="text-muted-foreground">
          <Trans>No target has started yet.</Trans>
        </p>
      )}
      <Facts
        rows={sla.targets.map((target) => {
          const state = targetState(target, policy?.warn_minutes, now)
          return [names[target.target], detail(target, state) || text[state]]
        })}
      />
    </Section>
  )
}

export function Sla() {
  const { c } = useCurrent()
  return c.sla ? <Targets sla={c.sla} /> : null
}
