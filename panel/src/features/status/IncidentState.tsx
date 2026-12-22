import { Trans } from "@lingui/react/macro"

import { Pill } from "@/components/Pill"
import { isClosed, useStatusText } from "@/features/status/text"
import type { StatusIncident } from "@/lib/api"

export function IncidentState({ incident: i }: { incident: StatusIncident }) {
  const text = useStatusText()
  if (!i.published_at)
    return (
      <Pill>
        <Trans>Draft</Trans>
      </Pill>
    )
  const tone = isClosed(i)
    ? "good"
    : i.state === "scheduled"
      ? "info"
      : i.impact === "major" || i.impact === "critical"
        ? "bad"
        : "warn"
  return <Pill tone={tone}>{text.incident[i.state]}</Pill>
}

export const startOf = (i: StatusIncident) =>
  (i.kind === "maintenance" && i.scheduled_start) || i.started_at || i.published_at || i.created_at
