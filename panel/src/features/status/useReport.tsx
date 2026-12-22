import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { useGo } from "@/features/public/useGo"
import { IncidentForm, type IncidentPrefill } from "@/features/status/IncidentForm"
import { useStatusComponents } from "@/features/status/queries"
import type { StatusMonitor, StatusPage } from "@/lib/api"
import { formatShort } from "@/lib/format"

export function useReport(page: StatusPage) {
  const { t, i18n } = useLingui()
  const { go } = useGo()
  const components = useStatusComponents(page.id).data ?? []
  const [prefill, setPrefill] = useState<IncidentPrefill>()
  return {
    report: (m: StatusMonitor) => {
      const part = components.find((c) => c.id === m.component_id)?.name ?? m.name
      const state = m.down_state ?? m.failure_state
      const monitor = m.name
      const at = formatShort(m.state_since, i18n.locale)
      setPrefill({
        title: t`${part} is not working`,
        impact: state === "degraded" ? "minor" : state === "partial_outage" ? "major" : "critical",
        components: { [m.component_id]: state },
        message: t`Our monitor ${monitor} has seen a problem since ${at}. We are looking into it.`,
      })
    },
    dialog: prefill && (
      <IncidentForm
        page={page}
        kind="incident"
        prefill={prefill}
        onClose={() => setPrefill(undefined)}
        onDone={(i) => go(`/status-pages/${page.id}/incidents/${i.id}`)}
      />
    ),
  }
}
