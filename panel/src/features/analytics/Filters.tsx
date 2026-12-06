import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { OPS, useView, type FilterOp } from "@/features/analytics/state"
import { useAnalyticsText, valueText } from "@/features/analytics/text"
import type { AnalyticsFilter } from "@/lib/api"

export function useFilterText() {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  return (f: AnalyticsFilter) => {
    const name = f.dimension === "prop" && f.prop ? f.prop : text.dimension[f.dimension]
    return `${name} ${text.op[f.op]} ${valueText(text, f.dimension, f.values[0] ?? "", i18n.locale)}`
  }
}

export function Filters() {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const label = useFilterText()
  const { view, setFilter, removeFilter, clearFilters } = useView()
  if (view.filters.length === 0) return null
  return (
    <div role="group" aria-label={t`Filters`} className="flex min-w-0 flex-wrap items-center gap-2">
      {view.filters.map((f, i) => (
        <MenuButton
          key={`${f.dimension}${i}`}
          align="start"
          button={
            <Button variant="secondary" size="xs" className="max-w-full">
              <span className="truncate" dir="auto">
                {label(f)}
              </span>
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
        >
          <DropdownMenuRadioGroup value={f.op} onValueChange={(op) => setFilter(i, { ...f, op: op as FilterOp })}>
            {OPS.map((op) => (
              <DropdownMenuRadioItem key={op} value={op}>
                {text.op[op]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => removeFilter(i)}>
              <Trans>Remove filter</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </MenuButton>
      ))}
      <Button variant="ghost" size="xs" onClick={clearFilters}>
        <Trans>Clear</Trans>
      </Button>
    </div>
  )
}
