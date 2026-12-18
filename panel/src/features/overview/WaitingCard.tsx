import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { Item, ItemContent, ItemGroup, ItemMedia } from "@/components/ui/item"
import { Wait } from "@/components/Wait"
import type { Home } from "@/features/overview/data"
import { productOf, type Product } from "@/lib/products"

type Waiting = { waiting: Home["inbox"]["waiting_conversations"]; products: Product[] }

export function WaitingList({ waiting, products }: Waiting) {
  const { t } = useLingui()
  return (
    <ItemGroup className="gap-0!">
      {waiting.map((c) => (
        <div key={c.id} role="listitem">
          <Item size="xs" render={<Link to={`/inbox/${c.id}`} />} className="flex-nowrap gap-3 px-2">
            <ItemMedia>
              <ProductMark inbox={productOf(products, c.inbox_id)?.inbox} />
            </ItemMedia>
            <ItemContent className="min-w-0">
              <span className="truncate font-medium">{c.subject || c.preview}</span>
              <span className="truncate text-xs text-muted-foreground">
                {c.contact.name || c.contact.email || t`Unnamed contact`}
              </span>
            </ItemContent>
            <Wait since={c.since} />
          </Item>
        </div>
      ))}
    </ItemGroup>
  )
}

export function WaitingCard({ waiting, products }: Waiting) {
  return (
    <section className="flex min-w-0 flex-col gap-3 border-t pt-5 xl:col-span-2">
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-medium">
            <Trans>These first</Trans>
          </h2>
          <p className="text-sm text-muted-foreground">
            <Trans>Waiting the longest</Trans>
          </p>
        </div>
        <LinkButton variant="ghost" size="sm" to="/inbox">
          <Trans>All</Trans>
        </LinkButton>
      </header>
      <div className="-mx-2">
        <WaitingList waiting={waiting} products={products} />
      </div>
    </section>
  )
}
