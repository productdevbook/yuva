import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Box } from "@/components/Box"
import { ProductMark } from "@/components/ProductMark"
import type { Home } from "@/features/overview/data"
import { productOf, type Product } from "@/lib/products"

export function ByProduct({ home, products }: { home: Home; products: Product[] }) {
  const { t, i18n } = useLingui()
  const rows = home.products
    .flatMap((p) => {
      const inbox = productOf(products, p.inbox_id)?.inbox
      return inbox ? [{ inbox, waiting: p.waiting }] : []
    })
    .toSorted((a, b) => b.waiting - a.waiting)
  const top = Math.max(1, ...rows.map((r) => r.waiting))
  return (
    <Box label={t`Waiting by product`} title={<Trans>Waiting by product</Trans>}>
      {rows.map((r) => (
        <Link
          key={r.inbox.id}
          to={scoped("/inbox", r.inbox.id)}
          className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(80px,2fr)_auto] items-center gap-4 border-t px-4 outline-none first:border-t-0 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="flex min-w-0 items-center gap-2">
            <ProductMark inbox={r.inbox} size="sm" />
            <span className="truncate">{r.inbox.name}</span>
          </span>
          <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-brand" style={{ width: `${(r.waiting / top) * 100}%` }} />
          </span>
          <span className="min-w-6 text-end font-semibold tabular-nums">{i18n.number(r.waiting)}</span>
        </Link>
      ))}
    </Box>
  )
}
