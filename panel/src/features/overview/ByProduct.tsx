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
        <Link key={r.inbox.id} to={scoped("/inbox", r.inbox.id)} className="y-rk hover:bg-(--noz)">
          <span className="y-row min-w-0">
            <ProductMark inbox={r.inbox} size="sm" />
            <span className="y-el">{r.inbox.name}</span>
          </span>
          <span aria-hidden className="y-bar">
            <i style={{ width: `${(r.waiting / top) * 100}%` }} />
          </span>
          <span className="y-b6 min-w-6 text-end">{i18n.number(r.waiting)}</span>
        </Link>
      ))}
    </Box>
  )
}
