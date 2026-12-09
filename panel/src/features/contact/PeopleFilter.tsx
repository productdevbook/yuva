import { Trans, useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"

import { PopoverButton } from "@/components/PopoverButton"
import { RemovableChip } from "@/components/RemovableChip"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import type { Directory } from "@/features/contact/directory"
import { useFilterNames } from "@/features/contact/filterNames"
import { lazy } from "@/lib/lazy"

const PeopleFilterFields = lazy(() =>
  import("@/features/contact/PeopleFilterFields").then((m) => ({ default: m.PeopleFilterFields }))
)

export function PeopleFilter({ directory }: { directory: Directory }) {
  return (
    <PopoverButton
      align="end"
      className="w-72"
      button={
        <Button variant="outline">
          <ListFilterIcon data-icon="inline-start" />
          <Trans>Filter</Trans>
        </Button>
      }
    >
      <PeopleFilterFields directory={directory} />
    </PopoverButton>
  )
}

export function ActiveFilters({ directory: { value, set, filters } }: { directory: Directory }) {
  const { t } = useLingui()
  const names = useFilterNames()
  const label = (f: string) => {
    if (f === "open" || f === "blocked" || f === "undeliverable") return names[f]
    const key = f.slice("attribute.".length)
    const name = key === "plan" ? names.plan : key === "country" ? names.country : key
    return `${name}: ${value(f)}`
  }
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      <ScopeChip />
      {filters.map((f) => {
        const text = label(f)
        return (
          <RemovableChip key={f} label={t`Remove the filter ${text}`} onRemove={() => set({ [f]: "" })}>
            {text}
          </RemovableChip>
        )
      })}
    </div>
  )
}
