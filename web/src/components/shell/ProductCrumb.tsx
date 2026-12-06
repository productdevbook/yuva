import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type ProductOption = { id: string; name: string; color?: string }

export function ProductSquare({ color, className }: { color?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-3 shrink-0 rounded-mark bg-muted-foreground", className)}
      style={color ? { backgroundColor: color } : undefined}
    />
  )
}

export function ProductCrumb({
  products,
  value,
  onChange,
}: {
  products: ProductOption[]
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useLingui()
  const current = products.find((p) => p.id === value) ?? products[0]
  if (!current) return null
  const name = current.name
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="max-w-44 gap-1.5 border border-hairline text-fg2 aria-expanded:bg-muted phone:px-1.5"
          />
        }
        aria-label={t`Product: ${name}`}
        data-testid="product-crumb"
      >
        <ProductSquare color={current.color} className="size-2.5" />
        <span className="min-w-0 truncate phone:sr-only">{name}</span>
        <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground phone:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-52">
        <DropdownMenuRadioGroup value={current.id} onValueChange={(v) => onChange(String(v))}>
          {products.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} data-testid={`product-crumb-${p.id}`}>
              <ProductSquare color={p.color} />
              <span className="truncate">{p.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
