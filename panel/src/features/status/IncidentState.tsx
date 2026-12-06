import { Trans } from "@lingui/react/macro"
import { CalendarIcon, CircleCheckIcon, PencilLineIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { isClosed, useStatusText } from "@/features/status/text"
import type { StatusIncident } from "@/lib/api"

export function IncidentState({ incident: i }: { incident: StatusIncident }) {
  const text = useStatusText()
  if (!i.published_at)
    return (
      <Badge variant="outline">
        <PencilLineIcon />
        <Trans>Draft</Trans>
      </Badge>
    )
  return (
    <Badge variant="outline">
      {isClosed(i) ? (
        <CircleCheckIcon className="text-good" />
      ) : i.state === "scheduled" ? (
        <CalendarIcon />
      ) : (
        <TriangleAlertIcon className={i.impact === "major" || i.impact === "critical" ? "text-late" : "text-warn"} />
      )}
      {text.incident[i.state]}
    </Badge>
  )
}

export const startOf = (i: StatusIncident) =>
  (i.kind === "maintenance" && i.scheduled_start) || i.started_at || i.published_at || i.created_at
