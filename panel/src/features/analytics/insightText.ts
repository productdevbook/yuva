import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import { formatMetric, useAnalyticsText, valueText } from "@/features/analytics/text"
import type { AnalyticsDimension, AnalyticsInsight } from "@/lib/api"

export const ORDER: AnalyticsInsight["kind"][] = [
  "metric_change",
  "metric_new",
  "support_hotspot",
  "row_change",
  "new_value",
]

export const SUPPORT_FILTERS = ["page", "hostname"]

function counted(metric: AnalyticsInsight["metric"], n: number) {
  switch (metric) {
    case "visitors":
      return plural(n, { one: "# visitor", other: "# visitors" })
    case "visits":
      return plural(n, { one: "# visit", other: "# visits" })
    case "pageviews":
      return plural(n, { one: "# view", other: "# views" })
    case "events":
      return plural(n, { one: "# event", other: "# events" })
    case "conversions":
      return plural(n, { one: "# conversion", other: "# conversions" })
    case "conversations":
      return plural(n, { one: "# conversation", other: "# conversations" })
    case "discussions":
      return plural(n, { one: "# discussion", other: "# discussions" })
    default:
      return null
  }
}

export function useInsightText() {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const pct = (v: number) =>
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0, signDisplay: "never" }).format(
      v / 100
    )
  return (x: AnalyticsInsight) => {
    const metric = text.metric[x.metric]
    const lower = metric.toLocaleLowerCase(i18n.locale)
    const now = formatMetric(x.metric, x.current, i18n.locale)
    const before = formatMetric(x.metric, x.previous ?? 0, i18n.locale)
    const change = pct(x.change ?? 0)
    const dimension = (x.dimension ?? "page") as AnalyticsDimension
    const dim = (text.dimension as Record<string, string>)[dimension] ?? dimension
    const kind = dim.toLocaleLowerCase(i18n.locale)
    const value = valueText(text, dimension, x.value ?? "", i18n.locale)
    const up = (x.change ?? 0) >= 0
    const fresh = !x.previous || x.change === undefined
    if (x.kind === "metric_new" || (x.kind === "metric_change" && fresh)) {
      const count = counted(x.metric, x.current)
      return count
        ? t`${count} in this range, none in the compared days.`
        : t`${metric}: ${now}, none in the compared days.`
    }
    switch (x.kind) {
      case "metric_change":
        return up
          ? t`${metric} rose ${change}: ${now}, against ${before} in the compared days.`
          : t`${metric} fell ${change}: ${now}, against ${before} in the compared days.`
      case "row_change":
        if (fresh) {
          const count = counted(x.metric, x.current)
          return count
            ? t`${dim} ${value}: ${count}, none in the compared days.`
            : t`${dim} ${value}: ${metric} ${now}, none in the compared days.`
        }
        return up
          ? t`${dim} ${value}: ${lower} rose ${change}, ${now} against ${before}.`
          : t`${dim} ${value}: ${lower} fell ${change}, ${now} against ${before}.`
      case "new_value": {
        const count = counted(x.metric, x.current)
        return count
          ? t`New ${kind}: ${value} with ${count}, none in the compared days.`
          : t`New ${kind}: ${value}. ${metric}: ${now}, none in the compared days.`
      }
      case "support_hotspot": {
        const rate = Math.round(x.current * 10) / 10
        const site = formatMetric("support_rate", x.previous ?? 0, i18n.locale)
        return plural(rate, {
          one: `${dim} ${value}: # conversation per 1,000 views, against ${site} across all pages.`,
          other: `${dim} ${value}: # conversations per 1,000 views, against ${site} across all pages.`,
        })
      }
    }
  }
}
