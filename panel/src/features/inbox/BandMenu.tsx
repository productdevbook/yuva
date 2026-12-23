import { ChevronDownIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export function BandMenu({
  name,
  value,
  options,
  all,
  onPick,
  strong,
}: {
  name: string
  value: string
  options: [string, string][]
  all?: string
  onPick: (value: string) => void
  strong?: boolean
}) {
  const picked = options.find(([v]) => v === value)?.[1]
  return (
    <MenuButton
      align="end"
      className="max-h-80 min-w-56 overflow-y-auto"
      button={
        <Button
          variant={picked || strong ? "outline" : "ghost"}
          size="sm"
          className={cn("max-w-48 font-normal", picked || strong ? "font-medium" : "text-muted-foreground")}
          aria-label={picked ? `${name}: ${picked}` : name}
        >
          <span className="truncate">{picked ?? name}</span>
          <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      }
    >
      <DropdownMenuRadioGroup value={value} onValueChange={(v: string) => onPick(v)}>
        {all !== undefined && (
          <DropdownMenuRadioItem closeOnClick value="">
            {all}
          </DropdownMenuRadioItem>
        )}
        {options.map(([v, label]) => (
          <DropdownMenuRadioItem closeOnClick key={v} value={v}>
            <span className="truncate">{label}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </MenuButton>
  )
}
