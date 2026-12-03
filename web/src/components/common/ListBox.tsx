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

export function FilterRow({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <div className="relative mt-4 flex flex-wrap items-center gap-2" data-testid={testId}>
      {children}
    </div>
  )
}

export const filterButton = "h-8 gap-1.5 px-2.5 font-normal"
export const filterButtonOn = "border-brand/40 bg-brand-wash font-medium text-brand hover:border-brand/60"

export function FilterMenu({
  value,
  onChange,
  options,
  anyLabel,
  label,
  testId,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  anyLabel: string
  label: string
  testId: string
}) {
  const current = options.find((o) => o.value === value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" className={cn(filterButton, "max-w-52", current && filterButtonOn)} />
        }
        aria-label={label}
        data-testid={testId}
      >
        <span className="truncate">{current?.label ?? anyLabel}</span>
        <ChevronDownIcon className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-vh-70 min-w-44">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(String(v))}>
          <DropdownMenuRadioItem value="">{anyLabel}</DropdownMenuRadioItem>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              <span className="truncate">{o.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
