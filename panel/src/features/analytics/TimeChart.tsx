import { Trans, useLingui } from "@lingui/react/macro"
import { StickyNoteIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { Choices } from "@/components/Choices"
import { ChartBlock } from "@/components/ChartBlock"
import { IconButton } from "@/components/IconButton"
import { useCurrentProperty } from "@/features/analytics/current"
import { Card, CardBody } from "@/features/reports/Card"
import { SUPPORT_FILTERS } from "@/features/analytics/insightText"
import { noteMarks } from "@/features/analytics/noteMarks"
import { Notes } from "@/features/analytics/Notes"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useAnalytics, useAnnotations, useShare } from "@/features/analytics/queries"
import { grainFor, grainsFor, type Grain, pickGrain, scopeOf, useView } from "@/features/analytics/state"
import { formatMetric, isFractional, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { lazy } from "@/lib/lazy"
import { openBucket } from "@/lib/openBucket"

const NoteDialog = lazy(() => import("@/features/analytics/NoteDialog").then((m) => ({ default: m.NoteDialog })))

export function TimeChart({ metric, goalId }: { metric: NumMetric; goalId?: string }) {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const { view, setGrain } = useView()
  const [adding, setAdding] = useState(false)
  const support = metric === "conversations"
  const grain = pickGrain(view.range, metric, view.grain)
  const grains = grainsFor(view.range, metric)
  const grainName = { "time:hour": t`Hourly`, "time:day": t`Daily`, "time:week": t`Weekly` } as const
  const compare = view.compare ?? { with: "previous" as const }
  const q = useAnalytics(property.id, {
    dataset: support ? "support" : undefined,
    metrics: [metric],
    dimensions: [grain],
    range: view.range,
    ...scopeOf(view),
    ...(support ? { filters: view.filters.filter((f) => SUPPORT_FILTERS.includes(f.dimension)) } : {}),
    compare,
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
    ...(before.length > 0 ? { previous: num(before[i]?.metrics, metric) } : {}),
  }))
  const { kept, partial } = openBucket(
    all.map((r) => r.at),
    hour ? "hour" : grain === "time:week" ? "week" : "day",
    q.data?.meta.timezone
  )
  const rows = all.slice(0, kept)
  const per = grain === "time:week" ? t`per week` : hour ? t`per hour` : t`per day`
  return (
    <Card>
      <CardBody className="pt-3.5">
        <ChartBlock
          title={`${text.metric[metric]} ${per}`}
          actions={
            <>
              {grains.length > 1 && (
                <Choices
                  size="sm"
                  label={t`Group by`}
                  value={grain as Grain}
                  options={grains.map((g) => [g, grainName[g]] as const)}
                  onChange={(g) => setGrain(g === grainFor(view.range, metric) ? undefined : g)}
                />
              )}
              {!share && (
                <IconButton label={t`Add note`} onClick={() => setAdding(true)}>
                  <StickyNoteIcon />
                </IconButton>
              )}
            </>
          }
          loading={q.isPending}
          error={q.error && <QueryProblem error={q.error} />}
          empty={<Trans>Nothing counted in this range.</Trans>}
          rows={rows}
          partial={partial}
          compared={before.length > 0}
          series={[
            { key: "value", label: text.metric[metric], color: "var(--chart-1)" },
            ...(before.length > 0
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
      </CardBody>
      {adding && (
        <Suspense fallback={null}>
          <NoteDialog propertyId={property.id} onClose={() => setAdding(false)} />
        </Suspense>
      )}
    </Card>
  )
}
