import { Trans, useLingui } from "@lingui/react/macro"
import { ChartLineIcon, TableIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { DataTable } from "@/components/DataTable"
import { IconButton } from "@/components/IconButton"
import { Skeleton } from "@/components/ui/skeleton"
import { lazy } from "@/lib/lazy"

const SeriesChart = lazy(() => import("@/components/SeriesChart").then((m) => ({ default: m.SeriesChart })))

export type ChartRow = { at: string; [key: string]: string | number | undefined }

export type ChartProps = {
  rows: ChartRow[]
  series: { key: string; label: string; color: string; dashed?: boolean }[]
  name: (at: string) => string
  format: (value: number) => string
  bars?: boolean
  decimals?: boolean
  marks?: { id: string; from: string; to: string; late?: boolean }[]
  partial?: string
  compared?: boolean
  target?: { value: number; label: string }
  className?: string
}

export function ChartBlock({
  title,
  actions,
  loading,
  error,
  empty,
  ...chart
}: ChartProps & {
  title: string
  actions?: React.ReactNode
  loading?: boolean
  error?: React.ReactNode
  empty?: React.ReactNode
}) {
  const { t } = useLingui()
  const [table, setTable] = useState(false)
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto font-medium">{title}</h2>
        {actions}
        <IconButton
          label={table ? t`Show as a chart` : t`Show as a table`}
          onClick={() => setTable(!table)}
          disabled={loading}
        >
          {table ? <ChartLineIcon /> : <TableIcon />}
        </IconButton>
      </div>
      {error ||
        (loading ? (
          <Skeleton className="h-64 w-full" />
        ) : empty && chart.rows.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{empty}</p>
        ) : table ? (
          <div className="max-h-96 overflow-y-auto">
            <DataTable
              label={title}
              rows={chart.rows}
              rowKey={(r) => r.at}
              columns={[
                {
                  key: "at",
                  head: t`Time`,
                  text: true,
                  cell: (r) => (r.at === chart.partial ? t`${chart.name(r.at)}, so far` : chart.name(r.at)),
                },
                ...chart.series.map((s) => ({
                  key: s.key,
                  head: s.label,
                  cell: (r: ChartRow) => (r[s.key] === undefined ? t`None` : chart.format(Number(r[s.key]))),
                })),
              ]}
            />
          </div>
        ) : (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <SeriesChart {...chart} />
          </Suspense>
        ))}
      {!table && !loading && !error && chart.rows.some((r) => r.at === chart.partial) && (
        <p className="text-xs text-muted-foreground">
          {chart.compared ? (
            <Trans>The dashed part is not complete yet, the compared days are.</Trans>
          ) : (
            <Trans>The dashed part is not complete yet.</Trans>
          )}
        </p>
      )}
    </section>
  )
}
