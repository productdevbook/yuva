import { useLingui } from "@lingui/react/macro"
import { ArrowDownRightIcon, ArrowUpRightIcon, LifeBuoyIcon, SparkleIcon } from "lucide-react"

import { ORDER, SUPPORT_FILTERS, useInsightText } from "@/features/analytics/insightText"
import { useInsights } from "@/features/analytics/queries"
import { Card } from "@/features/reports/Card"
import { scopeOf, type View } from "@/features/analytics/state"
import type { AnalyticsInsight, AnalyticsProperty, AnalyticsQuery } from "@/lib/api"

function iconOf(x: AnalyticsInsight) {
  if (x.kind === "support_hotspot") return LifeBuoyIcon
  if (x.kind === "new_value" || x.kind === "metric_new" || !x.previous || x.change === undefined) return SparkleIcon
  return x.change >= 0 ? ArrowUpRightIcon : ArrowDownRightIcon
}

export function InsightList({ items }: { items: AnalyticsInsight[] }) {
  const { t } = useLingui()
  const sentence = useInsightText()
  const shown = items.toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, 4)
  if (shown.length === 0) return null
  return (
    <Card title={t`What changed`} note={t`Compared with the previous period`}>
      <ul className="flex flex-col text-sm">
        {shown.map((x, i) => {
          const Icon = iconOf(x)
          return (
            <li key={i} className="flex items-start gap-2 border-t px-4 py-2.5 sm:px-[18px]">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 wrap-anywhere" dir="auto">
                {sentence(x)}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function OverviewInsights({ property, view }: { property: AnalyticsProperty; view: View }) {
  const scope = scopeOf(view)
  const base = { range: view.range, ...scope, compare: view.compare ?? { with: "previous" as const }, limit: 100 }
  const bodies: Omit<AnalyticsQuery, "insights">[] = [
    { ...base, metrics: ["visitors", "visits", "pageviews"] },
    { ...base, metrics: ["visitors"], dimensions: ["source"] },
    { ...base, metrics: ["visitors"], dimensions: ["page"] },
  ]
  if (property.inbox_id && scope.filters.every((f) => SUPPORT_FILTERS.includes(f.dimension)))
    bodies.push({
      dataset: "support",
      metrics: ["conversations", "support_rate", "pageviews"],
      dimensions: ["page"],
      range: view.range,
      filters: scope.filters,
      limit: 100,
    })
  const q = useInsights(
    property.id,
    bodies.map((b) => ({ ...b, insights: true }))
  )
  return <InsightList items={q.data ?? []} />
}
