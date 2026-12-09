import { useLingui } from "@lingui/react/macro"

import { ratingShare, slaShare } from "@/features/reports/figures"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import type { components } from "@/lib/schema.gen"

type S = components["schemas"]
export type ReportTarget = S["ReportTarget"]
export type TargetMetric = S["ReportTargetMetric"]

export const TARGET_METRICS: TargetMetric[] = [
  "first_reply_median",
  "first_reply_p90",
  "resolution_median",
  "resolution_p90",
  "sla_met_share",
  "good_rating_share",
]

export function isShare(metric: TargetMetric) {
  return metric === "sla_met_share" || metric === "good_rating_share"
}

export function actualOf(metric: TargetMetric, v: ReportValues | undefined) {
  switch (metric) {
    case "first_reply_median":
      return v?.first_reply_median_seconds
    case "first_reply_p90":
      return v?.first_reply_p90_seconds
    case "resolution_median":
      return v?.resolution_median_seconds
    case "resolution_p90":
      return v?.resolution_p90_seconds
    case "sla_met_share":
      return slaShare(v)
    case "good_rating_share":
      return ratingShare(v)
  }
}

export function goalOf(targets: ReportTarget[] | undefined, metric: TargetMetric) {
  const t = targets?.find((x) => x.metric === metric)
  return t && (isShare(metric) ? t.value / 1000 : t.value)
}

export function meets(metric: TargetMetric, actual: number, goal: number) {
  return isShare(metric) ? actual >= goal : actual <= goal
}

export function missed(targets: ReportTarget[] | undefined, metric: TargetMetric, v: ReportValues | undefined) {
  const goal = goalOf(targets, metric)
  const actual = actualOf(metric, v)
  return goal !== undefined && actual !== undefined && !meets(metric, actual, goal)
}

export function useGoalText() {
  const { t, i18n } = useLingui()
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  const value = (metric: TargetMetric, n: number) => (isShare(metric) ? percent.format(n) : formatSpan(n, i18n.locale))
  const names: Record<TargetMetric, string> = {
    first_reply_median: t`First reply, median`,
    first_reply_p90: t`First reply, 90th percentile`,
    resolution_median: t`Resolved in, median`,
    resolution_p90: t`Resolved in, 90th percentile`,
    sla_met_share: t`SLA met`,
    good_rating_share: t`Satisfied`,
  }
  return {
    names,
    value,
    bound: (metric: TargetMetric, goal: number) => {
      const shown = value(metric, goal)
      return isShare(metric) ? t`target at least ${shown}` : t`target at most ${shown}`
    },
    heading: (metric: TargetMetric, goal: number) => {
      const shown = value(metric, goal)
      return isShare(metric) ? t`Target at least ${shown}` : t`Target at most ${shown}`
    },
    short: (metric: TargetMetric, goal: number) => {
      const shown = value(metric, goal)
      return t`target ${shown}`
    },
  }
}
