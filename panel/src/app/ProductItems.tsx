import { Trans } from "@lingui/react/macro"
import { LayoutGridIcon } from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { useHome } from "@/features/overview/queries"
import type { Product } from "@/lib/products"

export function ProductItems({
  products,
  current,
  onPick,
}: {
  products: Product[]
  current: string
  onPick: (id: string) => void
}) {
  const home = useHome().data
  const waiting = (id: string) => home?.products.find((p) => p.inbox_id === id)?.waiting ?? 0
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => onPick("")}>
          <LayoutGridIcon />
          <Trans>All products</Trans>
          {home && home.inbox.waiting > 0 && (
            <span className="ms-auto text-xs text-muted-foreground tabular-nums">
              <Trans>{home.inbox.waiting} waiting</Trans>
            </span>
          )}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup value={current} onValueChange={(id) => onPick(id as string)}>
        {products.map((p) => (
          <DropdownMenuRadioItem closeOnClick key={p.id} value={p.id}>
            <ProductMark inbox={p.inbox} size="sm" />
            <span className="truncate">{p.inbox.name}</span>
            {waiting(p.id) > 0 && (
              <span className="ms-auto ps-3 text-xs font-semibold text-late tabular-nums">{waiting(p.id)}</span>
            )}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  )
}
