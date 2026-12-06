import type { ChartProps } from "@/components/ChartBlock"
import type { AnalyticsAnnotation, AnalyticsDimension } from "@/lib/api"

function bucketOf(buckets: string[], grain: AnalyticsDimension, day: string) {
  const key = grain === "time:hour" ? `${day}T00:00` : day
  return buckets.findLast((b) => b <= key) ?? buckets[0]
}

export function noteMarks(
  items: AnalyticsAnnotation[],
  buckets: string[],
  grain: AnalyticsDimension
): ChartProps["marks"] {
  const last = buckets.at(-1)
  if (!last) return []
  return items
    .filter((a) => a.starts_on <= last.slice(0, 10))
    .map((a) => ({
      id: a.id,
      from: bucketOf(buckets, grain, a.starts_on),
      to: bucketOf(buckets, grain, a.ends_on),
      late: a.kind === "alert",
    }))
}
