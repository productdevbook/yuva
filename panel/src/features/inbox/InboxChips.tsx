import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { STATUS_VIEWS, type InboxAddress } from "@/features/inbox/address"
import { useInboxNavGroups, useInboxNavKey } from "@/features/inbox/InboxNav"
import { useViewNames } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { lazy } from "@/lib/lazy"
import { useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

const ProductItems = lazy(() => import("@/features/inbox/ProductItems").then((m) => ({ default: m.ProductItems })))

export function InboxChips({ address, views }: { address: InboxAddress; views: ViewActions }) {
  const { t } = useLingui()
  const names = useViewNames()
  const products = useProducts() ?? []
  const { main, automatic, saved, mail } = useInboxNavGroups(address, views, true)
  const current = useInboxNavKey(address)
  const product = products.find((p) => p.id === address.product)
  const status = [
    { key: "waiting", to: address.href({ view: "waiting", assignee: undefined }), label: names.waiting },
    { key: "done", to: address.href({ view: "done", assignee: undefined }), label: names.done },
  ]
  const automaticChips = (automatic?.items ?? []).map((i) => {
    const mailbox = i.label
    return { ...i, label: t`Automatic mail in ${mailbox}` }
  })
  const chips = [
    ...main.items.slice(0, 2),
    ...status,
    ...main.items.slice(2),
    ...automaticChips,
    ...(saved?.items ?? []),
    ...mail.items,
  ]
  const here = (key: string) =>
    (STATUS_VIEWS as readonly string[]).includes(key)
      ? address.view === key && !address.saved && current !== "mine"
      : key === current
  return (
    <nav
      aria-label={t`Inbox`}
      className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-6 md:px-6 lg:hidden"
    >
      {products.length > 1 && (
        <MenuButton
          align="start"
          className="min-w-56"
          button={
            <Button variant="secondary" className="h-10 shrink-0 rounded-full px-4 font-normal md:h-8">
              {product && <ProductMark inbox={product.inbox} size="sm" />}
              {product ? product.inbox.name : t`All products`}
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
        >
          <ProductItems address={address} products={products} />
        </MenuButton>
      )}
      {chips.map((c) => {
        const on = here(c.key)
        const count = (c as { count?: string }).count
        return (
          <Link
            key={c.key}
            to={c.to}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:px-3",
              on ? "border-foreground bg-foreground font-medium text-background" : "bg-background hover:bg-muted"
            )}
          >
            {c.label}
            {count && <span className={cn("tabular-nums", on ? "opacity-70" : "text-muted-foreground")}>{count}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
