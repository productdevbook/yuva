import type { BarMenuItem } from "@/components/PageBar"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export function BarMenuItems({ items }: { items: BarMenuItem[] }) {
  return items.map((item, n) => (
    <DropdownMenuItem key={n} variant={item.danger ? "destructive" : "default"} onClick={item.onSelect}>
      {item.label}
    </DropdownMenuItem>
  ))
}
