import { Trans, useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"

import { ListChip } from "@/components/List"
import { ListChips, ListFilterButton } from "@/components/ListControls"
import { PickSelect } from "@/components/PickSelect"
import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"

export const ANY = "any"

export type FilterField = {
  key: string
  label: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
}

export function ListFilter({ fields }: { fields: FilterField[] }) {
  const on = fields.filter((f) => f.value !== ANY).length
  if (fields.length === 0) return null
  return (
    <PopoverButton
      align="start"
      className="flex w-72 flex-col gap-3"
      button={
        <Button variant="outline" className="max-sm:h-11">
          <ListFilterIcon data-icon="inline-start" />
          <Trans>Filter</Trans>
          {on > 0 && (
            <span className="rounded-full bg-brand-tint px-1.5 text-xs leading-[18px] font-semibold text-brand-ink tabular-nums">
              {on}
            </span>
          )}
        </Button>
      }
    >
      {fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1.5 text-[13px] font-medium text-ink-quiet">
          {f.label}
          <PickSelect label={f.label} value={f.value} options={f.options} onChange={f.onChange} />
        </label>
      ))}
    </PopoverButton>
  )
}

function Chip({ field }: { field: FilterField }) {
  const { t } = useLingui()
  const text = `${field.label}: ${field.options.find(([v]) => v === field.value)?.[1] ?? field.value}`
  return (
    <ListChip label={t`Remove the filter ${text}`} onRemove={() => field.onChange(ANY)}>
      {text}
    </ListChip>
  )
}

export function FilterChips({ fields, onClear }: { fields: FilterField[]; onClear: () => void }) {
  const on = fields.filter((f) => f.value !== ANY)
  if (on.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 max-sm:px-3">
      {on.map((f) => (
        <Chip key={f.key} field={f} />
      ))}
      <button type="button" className="text-[13px] font-medium text-link hover:underline" onClick={onClear}>
        <Trans>Clear the filters</Trans>
      </button>
    </div>
  )
}

export function PickFilter({ fields }: { fields: FilterField[] }) {
  return (
    <ListFilterButton
      groups={fields.map((f) => ({
        key: f.key,
        label: f.label,
        options: f.options.filter(([v]) => v !== ANY).map(([value, label]) => ({ value, label })),
      }))}
      value={Object.fromEntries(fields.map((f) => [f.key, f.value === ANY ? [] : [f.value]]))}
      onChange={(next) => {
        for (const f of fields) {
          const picked = next[f.key] ?? []
          const value = picked.find((v) => v !== f.value) ?? (picked.length > 0 ? f.value : ANY)
          if (value !== f.value) f.onChange(value)
        }
      }}
    />
  )
}

export function PickChips({
  fields,
  found,
  onClear,
}: {
  fields: FilterField[]
  found?: React.ReactNode
  onClear: () => void
}) {
  const on = fields.filter((f) => f.value !== ANY)
  if (on.length === 0) return null
  return (
    <ListChips found={found} onClear={onClear}>
      {on.map((f) => (
        <Chip key={f.key} field={f} />
      ))}
    </ListChips>
  )
}
