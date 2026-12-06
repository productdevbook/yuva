import { Trans, useLingui } from "@lingui/react/macro"
import { StickyNoteIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { IconButton } from "@/components/IconButton"
import { useCurrentProperty } from "@/features/analytics/current"
import { SUPPORT_FILTERS } from "@/features/analytics/insightText"
import { noteMarks } from "@/features/analytics/noteMarks"
import { Notes } from "@/features/analytics/Notes"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useAnalytics, useAnnotations, useShare } from "@/features/analytics/queries"
import { grainFor, scopeOf, useView } from "@/features/analytics/state"
import { formatMetric, isFractional, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { openBucket } from "@/lib/openBucket"

const NoteDialog = lazy(() => import("@/features/analytics/NoteDialog").then((m) => ({ default: m.NoteDialog })))

export function TimeChart({ metric, goalId }: { metric: NumMetric; goalId?: string }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const { view } = useView()
  const [adding, setAdding] = useState(false)
  const support = metric === "conversations"
  const grain = grainFor(view.range, metric)
  const q = useAnalytics(property.id, {
    dataset: support ? "support" : undefined,
    metrics: [metric],
    dimensions: [grain],
    range: view.range,
    ...scopeOf(view),
    ...(support ? { filters: view.filters.filter((f) => SUPPORT_FILTERS.includes(f.dimension)) } : {}),
    compare: view.compare,
    goal_id: goalId,
  })
  const notes = useAnnotations(property.id, q.data?.meta.from, q.data?.meta.to).data ?? []
  const hour = grain === "time:hour"
  const tick = new Intl.DateTimeFormat(i18n.locale, {
    ...(hour ? { timeStyle: "short" } : { day: "numeric", month: "short" }),
    timeZone: "UTC",
  })
  const name = (at: string) => {
    const d = new Date(at.includes("T") ? `${at}:00Z` : `${at}T00:00:00Z`)
    return Number.isNaN(d.getTime()) ? at : tick.format(d)
  }
  const before = q.data?.comparison?.rows ?? []
  const all = (q.data?.rows ?? []).map((r, i) => ({
    at: r.dimensions[0] ?? "",
    value: num(r.metrics, metric) ?? 0,
    ...(view.compare ? { previous: num(before[i]?.metrics, metric) ?? 0 } : {}),
  }))
  const { kept, partial } = openBucket(
    all.map((r) => r.at),
    hour ? "hour" : grain === "time:week" ? "week" : "day",
    q.data?.meta.timezone
  )
  const rows = all.slice(0, kept)
  const per = grain === "time:week" ? t`per week` : hour ? t`per hour` : t`per day`
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ChartBlock
        title={`${text.metric[metric]} ${per}`}
        actions={
          !share && (
            <IconButton label={t`Add note`} onClick={() => setAdding(true)}>
              <StickyNoteIcon />
            </IconButton>
          )
        }
        loading={q.isPending}
        error={q.error && <QueryProblem error={q.error} />}
        empty={<Trans>Nothing counted in this range.</Trans>}
        rows={rows}
        partial={partial}
        compared={!!view.compare}
        series={[
          { key: "value", label: text.metric[metric], color: "var(--chart-1)" },
          ...(view.compare
            ? [{ key: "previous", label: t`Compared days`, color: "var(--chart-3)", dashed: true }]
            : []),
        ]}
        name={name}
        format={(v) => formatMetric(metric, v, i18n.locale)}
        decimals={isFractional(metric)}
        marks={noteMarks(
          notes,
          rows.map((r) => r.at),
          grain
        )}
      />
      {!share && <Notes propertyId={property.id} items={notes} />}
      {adding && (
        <Suspense fallback={null}>
          <NoteDialog propertyId={property.id} onClose={() => setAdding(false)} />
        </Suspense>
      )}
    </div>
  )
}
