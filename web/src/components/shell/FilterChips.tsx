import { Trans, useLingui } from "@lingui/react/macro"
import { ListFilterIcon, XIcon } from "lucide-react"
import { useId } from "react"

import { useScrollFade } from "@/components/common/useScrollFade"
import { ShortcutTip } from "@/components/shell/PageHeader"
import { ProductSquare } from "@/components/shell/ProductCrumb"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useHotkeys } from "@/hooks/use-hotkeys"

type FilterOp = {
  value: string
  label: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
}

export type ActiveFilter = {
  key: string
  label: string
  value: string
  color?: string
  op?: FilterOp
  testId?: string
  onRemove: () => void
}

export function FilterButton({
  open,
  onOpenChange,
  active = 0,
  shortcut,
  look = "default",
  panel = "menu",
  ariaLabel,
  children,
}: {
  panel?: "menu" | "form"
  open: boolean
  onOpenChange: (open: boolean) => void
  active?: number
  shortcut?: string
  look?: "default" | "icon"
  ariaLabel?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const label = t`Filter`
  useHotkeys(shortcut ? { [shortcut]: () => onOpenChange(true) } : {}, !!shortcut)
  if (look === "icon")
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <ShortcutTip label={label} shortcut={shortcut}>
          <PopoverTrigger
            render={
              <Button variant="plain" size="icon-bar" className={active > 0 ? "text-foreground" : "text-faint"} />
            }
            aria-label={ariaLabel ?? label}
            data-testid="filter-button"
          >
            <ListFilterIcon aria-hidden />
          </PopoverTrigger>
        </ShortcutTip>
        <PopoverContent
          align="end"
          className={panel === "form" ? "w-64 gap-2 p-2" : "w-50 gap-0 rounded-panel p-1.25 shadow-menu"}
          data-testid="filter-menu"
        >
          {children}
        </PopoverContent>
      </Popover>
    )
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <ShortcutTip label={label} shortcut={shortcut}>
        <PopoverTrigger
          render={<Button variant="ghost" size="bar" className="aria-expanded:text-foreground phone:w-7 phone:px-0" />}
          aria-label={label}
          data-testid="filter-button"
        >
          <ListFilterIcon aria-hidden />
          <span data-label>{label}</span>
          {active > 0 && <span className="text-caption text-foreground tabular-nums phone:hidden">{active}</span>}
        </PopoverTrigger>
      </ShortcutTip>
      <PopoverContent align="end" className="w-64 gap-2 p-2" data-testid="filter-menu">
        {children}
      </PopoverContent>
    </Popover>
  )
}

export function FilterChips({
  filters,
  onClear,
  lead,
  clearTestId = "filter-chips-clear",
}: {
  filters: ActiveFilter[]
  onClear?: () => void
  lead?: React.ReactNode
  clearTestId?: string
}) {
  const { t } = useLingui()
  const fade = useScrollFade<HTMLDivElement>(filters.length)
  if (filters.length === 0 && !lead) return null
  return (
    <div className="h-9 shrink-0 border-b border-hairline bg-background">
      <div
        {...fade}
        className="flex h-full items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] phone:px-3"
        role="group"
        aria-label={t`Filter`}
        data-testid="filter-chips"
      >
        {lead}
        {filters.map((f) => {
          const name = `${f.label}: ${f.value}`
          return (
            <span
              key={f.key}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-hairline ps-2 pe-0.5 text-caption"
              data-testid={f.testId ?? "filter-chip"}
            >
              <span className="text-muted-foreground">{f.label}</span>
              {f.op && <OpMenu op={f.op} />}
              {f.color !== undefined && <ProductSquare color={f.color} className="size-2.5" />}
              <span className="max-w-40 truncate text-foreground">{f.value}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={f.onRemove}
                aria-label={t`Remove filter: ${name}`}
                className="size-5 rounded-sm"
              >
                <XIcon aria-hidden />
              </Button>
            </span>
          )
        })}
        {onClear && filters.length > 1 && (
          <Button
            variant="ghost"
            size="xs"
            onClick={onClear}
            className="shrink-0 text-caption"
            data-testid={clearTestId}
          >
            <Trans>Clear filters</Trans>
          </Button>
        )}
      </div>
    </div>
  )
}

export function InlineFilterChip({ filter }: { filter: ActiveFilter }) {
  const { t } = useLingui()
  const name = `${filter.label}: ${filter.value}`
  return (
    <span
      className="inline-flex h-6 max-w-40 min-w-0 items-center gap-1.5 rounded-md border border-line ps-2 pe-0.5 text-caption text-fg2"
      data-testid={filter.testId ?? "filter-chip"}
    >
      {filter.color !== undefined && <ProductSquare color={filter.color} className="size-2 rounded-xs" />}
      <span className="truncate">{filter.value}</span>
      <Button
        variant="faint"
        size="icon-xs"
        onClick={filter.onRemove}
        aria-label={t`Remove filter: ${name}`}
        className="size-5 rounded-sm"
      >
        <XIcon aria-hidden />
      </Button>
    </span>
  )
}

function OpMenu({ op }: { op: FilterOp }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-sm px-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {op.label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={op.value} onValueChange={(v) => op.onChange(String(v))}>
          {op.options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function FilterField({
  label,
  children,
}: {
  label: React.ReactNode
  children: (id: string) => React.ReactNode
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="text-small text-muted-foreground">
        {label}
      </Label>
      {children(id)}
    </div>
  )
}
