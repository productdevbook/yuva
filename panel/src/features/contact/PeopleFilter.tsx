import { Trans, useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"

import { PopoverButton } from "@/components/PopoverButton"
import { RemovableChip } from "@/components/RemovableChip"
import { ScopeChip } from "@/components/ScopeChip"
import { Button } from "@/components/ui/button"
import type { Directory } from "@/features/contact/directory"
import { useFilterNames } from "@/features/contact/filterNames"
import { useFieldFormat } from "@/features/fields/value"
import type { CustomField } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useCustomFields } from "@/lib/workspace"

const PeopleFilterFields = lazy(() =>
  import("@/features/contact/PeopleFilterFields").then((m) => ({ default: m.PeopleFilterFields }))
)

export function PeopleFilter({ directory }: { directory: Directory }) {
  return (
    <PopoverButton
      align="end"
      className="max-h-(--available-height) w-72 overflow-y-auto"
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

function typed(field: CustomField, raw: string) {
  if (field.type === "checkbox") return raw === "true" ? true : raw === "false" ? false : undefined
  if (field.type === "number") return Number.isFinite(Number(raw)) ? Number(raw) : undefined
  if (field.type === "date") return /^\d{4}-\d\d-\d\d$/.test(raw) && Date.parse(raw) ? raw : undefined
  return raw
}

function FilterChip({ text, onRemove }: { text: string; onRemove: () => void }) {
  const { t } = useLingui()
  return (
    <RemovableChip label={t`Remove the filter ${text}`} onRemove={onRemove}>
      {text}
    </RemovableChip>
  )
}

function AttributeChip({ name, value, onRemove }: { name: string; value: string; onRemove: () => void }) {
  const names = useFilterNames()
  const format = useFieldFormat()
  const key = name.slice("attribute.".length)
  const field = useCustomFields("contact").data?.find((f) => f.key === key)
  const known = field && typed(field, value)
  const label = field?.name ?? (key === "plan" ? names.plan : key === "country" ? names.country : key)
  return (
    <FilterChip text={`${label}: ${field && known !== undefined ? format(field, known) : value}`} onRemove={onRemove} />
  )
}

export function ActiveFilters({ directory: { value, set, filters } }: { directory: Directory }) {
  const names = useFilterNames()
  return (
    <div className="flex flex-wrap gap-2 empty:hidden">
      <ScopeChip />
      {filters.map((f) => {
        const remove = () => set({ [f]: "" })
        return f === "open" || f === "blocked" || f === "undeliverable" ? (
          <FilterChip key={f} text={names[f]} onRemove={remove} />
        ) : (
          <AttributeChip key={f} name={f} value={value(f)} onRemove={remove} />
        )
      })}
    </div>
  )
}
