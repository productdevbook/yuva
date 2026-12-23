import { Trans, useLingui } from "@lingui/react/macro"

import { Box } from "@/components/Box"
import { ProductMark } from "@/components/ProductMark"
import { useGroups } from "@/features/reports/GroupTable"
import type { ReportPeriod } from "@/features/reports/period"
import type { ReportGroupBy } from "@/lib/api"
import { useProducts } from "@/lib/products"

function Rank({ period, by, title }: { period: ReportPeriod; by: ReportGroupBy; title: React.ReactNode }) {
  const { i18n } = useLingui()
  const products = useProducts()
  const { rows, loading } = useGroups(period, by)
  const shown = rows
    .map((r) => ({ ...r, n: r.v.opened ?? 0 }))
    .filter((r) => r.n > 0)
    .toSorted((a, b) => b.n - a.n)
  const top = Math.max(1, ...shown.map((r) => r.n))
  return (
    <Box title={title}>
      {!loading && shown.length === 0 && (
        <p className="px-4 py-3 text-sm text-ink-quiet">
          <Trans>Nothing came in.</Trans>
        </p>
      )}
      {shown.map((r) => {
        const inbox = by === "inbox" ? products?.find((p) => p.id === r.key)?.inbox : undefined
        return (
          <div
            key={r.key}
            className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(80px,2fr)_auto] items-center gap-4 border-t px-4 first:border-t-0"
          >
            <span className="flex min-w-0 items-center gap-2">
              {inbox && <ProductMark inbox={inbox} size="sm" />}
              <span className="truncate">{r.name}</span>
            </span>
            <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-brand" style={{ width: `${(r.n / top) * 100}%` }} />
            </span>
            <span className="min-w-6 text-end font-semibold tabular-nums">{i18n.number(r.n)}</span>
          </div>
        )
      })}
    </Box>
  )
}

export function RankCards({ period }: { period: ReportPeriod }) {
  const many = (useProducts()?.length ?? 0) > 1 && !period.product
  return (
    <div className={many ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
      {many && <Rank period={period} by="inbox" title={<Trans>Came in by product</Trans>} />}
      <Rank period={period} by="channel" title={<Trans>Came in by channel</Trans>} />
    </div>
  )
}
