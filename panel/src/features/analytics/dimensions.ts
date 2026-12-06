import { hasApps, type NumMetric, type Wording } from "@/features/analytics/text"
import type { AnalyticsFilterDimension, AnalyticsProperty } from "@/lib/api"

export type Group = "pages" | "sources" | "locations" | "devices"

export function groupDimensions(group: Group, p: AnalyticsProperty): AnalyticsFilterDimension[] {
  switch (group) {
    case "pages":
      return ["page", "entry_page", "exit_page", "hostname"]
    case "sources":
      return ["channel", "source", "referrer", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]
    case "locations":
      return p.audience === "children" ? ["country"] : ["country", "region", "city"]
    case "devices":
      if (!hasApps(p))
        return ["device", "browser", "browser_version", "os", "os_version", "screen_size", "language", "platform"]
      if (!p.platforms.includes("web")) return ["platform", "app_version", "device", "os", "os_version", "language"]
      return [
        "platform",
        "app_version",
        "device",
        "browser",
        "browser_version",
        "os",
        "os_version",
        "screen_size",
        "language",
      ]
  }
}

export function deviceCard(p: AnalyticsProperty): AnalyticsFilterDimension[] {
  if (!hasApps(p)) return ["device", "browser", "os"]
  return p.platforms.includes("web") ? ["platform", "browser", "os"] : ["platform", "app_version", "os"]
}

export function tableMetrics(dim: AnalyticsFilterDimension, wording: Wording): NumMetric[] {
  if (dim !== "page") return ["visitors", "visits", "pageviews", "bounce_rate", "visit_duration"]
  return wording === "screens"
    ? ["visitors", "pageviews", "bounce_rate"]
    : ["visitors", "pageviews", "bounce_rate", "time_on_page", "scroll_depth"]
}
