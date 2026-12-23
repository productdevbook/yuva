import { Trans, useLingui } from "@lingui/react/macro"
import { StickyNoteIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { Change } from "@/components/Change"
import { Choices } from "@/components/Choices"
import { FigureBars } from "@/components/FigureBars"
import { FigureCard } from "@/components/FigureCard"
import { IconButton } from "@/components/IconButton"
import type { Stat } from "@/components/Stats"
import { useCurrentProperty } from "@/features/analytics/current"
import { SUPPORT_FILTERS } from "@/features/analytics/insightText"
import { Notes } from "@/features/analytics/Notes"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useAnalytics, useAnnotations, useShare } from "@/features/analytics/queries"
import { grainFor, grainsFor, type Grain, pickGrain, scopeOf, useView } from "@/features/analytics/state"
import { formatMetric, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { useBucketNames } from "@/features/reports/bucket"
import { lazy } from "@/lib/lazy"
import { openBucket } from "@/lib/openBucket"

const NoteDialog = lazy(() => import("@/features/analytics/NoteDialog").then((m) => ({ default: m.NoteDialog })))

export function FigureChart({
  label,
  stats,
  loading,
  metric,
  goalId,
}: {
  label: string
  stats: Stat[]
  loading?: boolean
  metric: NumMetric
  goalId?: string
}) {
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
  const q = useAnalytics(property.id, {
    dataset: support ? "support" : undefined,
    metrics: [metric],
    dimensions: [grain],
    range: view.range,
    ...scopeOf(view),
    ...(support ? { filters: view.filters.filter((f) => SUPPORT_FILTERS.includes(f.dimension)) } : {}),
    compare: view.compare ?? { with: "previous" as const },
    goal_id: goalId,
  })
  const notes = useAnnotations(property.id, q.data?.meta.from, q.data?.meta.to).data ?? []
  const hour = grain === "time:hour"
  const names = useBucketNames(hour ? "hour" : grain === "time:week" ? "week" : "day", true)
  const at = (s: string) => (hour && !s.endsWith("Z") ? `${s}:00Z` : s)
  const show = (v: number | undefined) => (v === undefined ? t`None` : formatMetric(metric, v, i18n.locale))
  const before = q.data?.comparison?.rows ?? []
  const all = (q.data?.rows ?? []).map((r) => r.dimensions[0] ?? "")
  const { kept, partial } = openBucket(
    all,
    hour ? "hour" : grain === "time:week" ? "week" : "day",
    q.data?.meta.timezone
  )
  const bars = (q.data?.rows ?? []).slice(0, kept).map((r, i) => {
    const key = r.dimensions[0] ?? ""
    const value = num(r.metrics, metric) ?? 0
    return {
      key,
      label: names.label(at(key)),
      title: names.title(at(key)),
      value,
      shown: show(value),
      partial: key === partial,
      more: before.length > 0 ? [show(num(before[i]?.metrics, metric))] : undefined,
    }
  })
  const picked = stats.find((s) => s.picked)?.key
  return (
    <>
      <FigureCard
        label={label}
        figures={stats.map((s) => ({
          key: s.key,
          label: s.label,
          value: s.value,
          note: s.note,
          help: s.help,
          delta: s.change !== undefined && (
            <Change value={Math.round(s.change * 100) / 100} goodDown={s.goodDown} title={s.changeNote} />
          ),
        }))}
        picked={picked}
        onPick={stats.some((s) => s.onPick) ? (k) => stats.find((s) => s.key === k)?.onPick?.() : undefined}
        loading={loading}
        note={partial && <Trans>The hatched bar is not complete yet.</Trans>}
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
      >
        {(table) =>
          q.error ? (
            <div className="p-4">
              <QueryProblem error={q.error} />
            </div>
          ) : (
            <>
              <FigureBars
                label={text.metric[metric]}
                bars={bars}
                table={table}
                loading={q.isPending}
                heads={[t`Time`, text.metric[metric], ...(before.length > 0 ? [t`Compared days`] : [])]}
                empty={<Trans>Nothing counted in this range.</Trans>}
              />
              {!share && notes.length > 0 && (
                <div className="border-t px-4 py-2">
                  <Notes propertyId={property.id} items={notes} />
                </div>
              )}
            </>
          )
        }
      </FigureCard>
      {adding && (
        <Suspense fallback={null}>
          <NoteDialog propertyId={property.id} onClose={() => setAdding(false)} />
        </Suspense>
      )}
    </>
  )
}
