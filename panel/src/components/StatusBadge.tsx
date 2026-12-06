import { useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon, WrenchIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { components } from "@/lib/schema.gen"

export function StatusBadge({ state }: { state: components["schemas"]["StatusComponentStateValue"] }) {
  const { t } = useLingui()
  const label = {
    operational: t`Operational`,
    degraded: t`Degraded performance`,
    partial_outage: t`Partial outage`,
    major_outage: t`Major outage`,
    maintenance: t`Under maintenance`,
  }[state]
  return (
    <Badge variant="outline">
      {state === "operational" ? (
        <CircleCheckIcon className="text-good" />
      ) : state === "maintenance" ? (
        <WrenchIcon />
      ) : (
        <TriangleAlertIcon className={state === "degraded" ? "text-warn" : "text-late"} />
      )}
      {label}
    </Badge>
  )
}
