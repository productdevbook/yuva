import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import type { ProductRow } from "@/features/overview/data"

const SHOWN = 10

export function ProductList({ rows }: { rows: ProductRow[] }) {
  const { t, i18n } = useLingui()
  const [all, setAll] = useState(false)
  const shown = all || rows.length <= SHOWN + 2 ? rows : rows.slice(0, SHOWN)
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Side title={<Trans>Products</Trans>}>
      <ul className="-mx-2 flex flex-col">
        {shown.map(({ inbox, home }) => (
          <li key={inbox.id}>
            <Link
              to={`/products/${inbox.id}`}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ProductMark inbox={inbox} size="sm" />
              <span className="min-w-0 flex-1 truncate">{inbox.name}</span>
              {home.waiting > 0 ? (
                <span className="font-medium text-late tabular-nums">{number.format(home.waiting)}</span>
              ) : (
                <span className="text-muted-foreground" aria-label={t`None waiting`}>
                  —
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {shown.length < rows.length && (
        <Button variant="ghost" size="sm" className="-ms-2 self-start" onClick={() => setAll(true)}>
          <Plural value={rows.length} one="Show # product" other="Show all # products" />
        </Button>
      )}
    </Side>
  )
}
