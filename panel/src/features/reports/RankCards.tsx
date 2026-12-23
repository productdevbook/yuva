import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { ProductMark } from "@/components/ProductMark"
import { Card } from "@/features/reports/Card"
import { Ranks } from "@/features/reports/Figs"
import { useGroups } from "@/features/reports/GroupTable"
import type { ReportPeriod } from "@/features/reports/period"
import type { ReportGroupBy } from "@/lib/api"
import { useProducts } from "@/lib/products"

function Rank({
  period,
  by,
  title,
  label,
}: {
  period: ReportPeriod
  by: ReportGroupBy
  title: React.ReactNode
  label: string
}) {
  const { i18n } = useLingui()
  const products = useProducts()
  const { rows, loading } = useGroups(period, by)
  const shown = rows
    .map((r) => ({ ...r, n: r.v.opened ?? 0 }))
    .filter((r) => r.n > 0)
    .toSorted((a, b) => b.n - a.n)
  const total = shown.reduce((n, r) => n + r.n, 0)
  return (
    <Card
      label={label}
      title={title}
      note={!loading && total > 0 ? <Plural value={total} one="# conversation" other="# conversations" /> : undefined}
    >
      {!loading && shown.length === 0 && (
        <p className="y-s13 y-q px-4 py-3">
          <Trans>Nothing came in.</Trans>
        </p>
      )}
      <Ranks
        label={label}
        rows={shown.map((r) => {
          const inbox = by === "inbox" ? products?.find((p) => p.id === r.key)?.inbox : undefined
          return {
            key: r.key,
            label: (
              <span className="y-row min-w-0">
                {inbox && <ProductMark inbox={inbox} size="sm" />}
                <span className="y-el">{r.name}</span>
              </span>
            ),
            value: r.n,
            shown: i18n.number(r.n),
          }
        })}
      />
    </Card>
  )
}

export function RankCards({ period }: { period: ReportPeriod }) {
  const { t } = useLingui()
  const many = (useProducts()?.length ?? 0) > 1 && !period.product
  return (
    <div className={many ? "y-grid2 items-start" : "grid gap-4"}>
      {many && (
        <Rank period={period} by="inbox" label={t`Came in by product`} title={<Trans>Came in by product</Trans>} />
      )}
      <Rank period={period} by="channel" label={t`Came in by channel`} title={<Trans>Came in by channel</Trans>} />
    </div>
  )
}
