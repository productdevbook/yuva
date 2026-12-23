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
import { useContactTags, useCustomFields } from "@/lib/workspace"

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

function TagFilters({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useLingui()
  const tags = useContactTags().data
  return ids.map((id) => {
    const name = tags && (tags.find((x) => x.id === id)?.name ?? t`Unknown`)
    return (
      <FilterChip
        key={id}
        text={name ? `${t`People tags`}: ${name}` : t`People tags`}
        onRemove={() => onChange(ids.filter((x) => x !== id))}
      />
    )
  })
}

export function ActiveFilters({
  directory: { value, set, filters, matching, narrowed, clear },
  found,
}: {
  directory: Directory
  found?: React.ReactNode
}) {
  const names = useFilterNames()
  return (
    <div className="y-tl y-chips empty:hidden">
      <ScopeChip />
      {filters.map((f) => {
        const remove = () => set({ [f]: "" })
        if (f === "tag_id")
          return <TagFilters key={f} ids={matching.tag_id ?? []} onChange={(ids) => set({ tag_id: ids.join(",") })} />
        return f === "open" || f === "blocked" || f === "undeliverable" ? (
          <FilterChip key={f} text={names[f]} onRemove={remove} />
        ) : (
          <AttributeChip key={f} name={f} value={value(f)} onRemove={remove} />
        )
      })}
      {narrowed && (
        <>
          {found && <span className="y-s13 y-q">{found}</span>}
          <button type="button" className="y-lk y-s13" onClick={clear}>
            <Trans>Clear the filters</Trans>
          </button>
        </>
      )}
    </div>
  )
}
