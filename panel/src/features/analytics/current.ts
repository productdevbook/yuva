import { useOutletContext } from "@hamur/adapter-react"

import type { AnalyticsProperty } from "@/lib/api"

export function useCurrentProperty() {
  return useOutletContext<{ property: AnalyticsProperty }>().property
}

export function offersPersistent(p: Pick<AnalyticsProperty, "consent_features">) {
  return p.consent_features.includes("persistent")
}
