import { Trans } from "@lingui/react/macro"

import { useAnalyticsProperties } from "@/features/analytics/properties"

export function usePropertyOptions() {
  const properties = useAnalyticsProperties().data?.items ?? []
  if (properties.length === 0) return []
  return [
    {
      key: "analytics_property_id" as const,
      kind: "select" as const,
      label: <Trans>Analytics</Trans>,
      hint: <Trans>Counts page views of the public page without cookies.</Trans>,
      options: properties.map((p): [string, string] => [p.id, p.name]),
    },
  ]
}
