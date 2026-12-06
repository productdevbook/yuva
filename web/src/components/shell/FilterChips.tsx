import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useId } from "react"

import { useScrollFade } from "@/components/common/useScrollFade"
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

export function FilterChips({ filters, onClear }: { filters: ActiveFilter[]; onClear?: () => void }) {
  const { t } = useLingui()
  const fade = useScrollFade<HTMLDivElement>(filters.length)
  if (filters.length === 0) return null
  return (
    <div className="h-9 shrink-0 border-b border-hairline bg-background">
      <div
        {...fade}
        className="flex h-full items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] phone:px-3"
        role="group"
        aria-label={t`Filter`}
        data-testid="filter-chips"
      >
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
            data-testid="filter-chips-clear"
          >
            <Trans>Clear filters</Trans>
          </Button>
        )}
      </div>
    </div>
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
