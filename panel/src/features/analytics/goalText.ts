import { useLingui } from "@lingui/react/macro"

import type { AnalyticsGoal } from "@/lib/api"

export function useGoalText() {
  const { t, i18n } = useLingui()
  return (g: AnalyticsGoal) => {
    const path = g.path_pattern ?? "/"
    switch (g.kind) {
      case "pageview":
        return t`Page view of ${path}`
      case "scroll": {
        const pct = new Intl.NumberFormat(i18n.locale, { style: "percent" }).format((g.scroll_pct ?? 0) / 100)
        return t`Scrolled to ${pct} on ${path}`
      }
      case "event": {
        const event = g.event_name ?? ""
        const key = g.prop_key
        const value = g.prop_value ?? ""
        return key ? t`Event ${event} with ${key} = ${value}` : t`Event ${event}`
      }
    }
  }
}
