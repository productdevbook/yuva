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

const ALL = "bg-faint"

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
  allLabel,
  look = "crumb",
}: {
  products: ProductOption[]
  value: string
  onChange: (id: string) => void
  allLabel?: string
  look?: "crumb" | "chip"
}) {
  const { t } = useLingui()
  const all: ProductOption | undefined = allLabel !== undefined ? { id: "", name: allLabel } : undefined
  const current = products.find((p) => p.id === value) ?? all ?? products[0]
  if (!current) return null
  const name = current.name
  const options = all ? [all, ...products] : products
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          look === "chip" ? (
            <Button
              variant="ghost"
              size="xs"
              className="max-w-44 gap-1.5 border border-hairline text-fg2 aria-expanded:bg-muted phone:px-1.5"
            />
          ) : (
            <Button variant="ghost" size="bar" className="-ms-1.5 max-w-48 gap-1.5 px-1.5 font-medium" />
          )
        }
        aria-label={t`Product: ${name}`}
        data-testid="product-crumb"
      >
        <ProductSquare color={current.color} className={current.id ? "size-2.5" : cn("size-2.5", ALL)} />
        <span className="min-w-0 truncate phone:sr-only">{name}</span>
        <ChevronDownIcon aria-hidden className="size-3 text-muted-foreground phone:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-52">
        <DropdownMenuRadioGroup value={current.id} onValueChange={(v) => onChange(String(v))}>
          {options.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} data-testid={`product-crumb-${p.id || "all"}`}>
              <ProductSquare color={p.color} className={p.id ? undefined : ALL} />
              <span className="truncate">{p.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
