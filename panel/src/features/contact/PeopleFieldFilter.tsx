import { useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Directory } from "@/features/contact/directory"
import { useResetState } from "@/hooks/use-reset-state"
import type { CustomField } from "@/lib/api"

// Values are stored trimmed, so a lone space is never one of them.
const ANY = " "

export function PickAttribute({
  id,
  value,
  options,
  onChange,
}: {
  id: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
}) {
  const { t } = useLingui()
  const gone: [string, string][] = value && !options.some(([v]) => v === value) ? [[value, value]] : []
  return (
    <PickSelect
      id={id}
      value={value || ANY}
      options={[[ANY, t`Any`], ...options, ...gone]}
      onChange={(v) => onChange(v === ANY ? "" : v)}
    />
  )
}

function ExactValue({
  field,
  value,
  onChange,
  ...common
}: {
  id: string
  field: CustomField
  value: string
  onChange: (value: string) => void
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}) {
  const [draft, setDraft] = useResetState(value, value)
  const send = (raw: string) => raw.trim() !== value && onChange(raw.trim())
  return (
    <Input
      {...common}
      type={field.type === "date" ? "date" : "text"}
      inputMode={field.type === "number" ? "decimal" : undefined}
      maxLength={field.type === "date" ? undefined : 1000}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value)
        if (field.type === "date") send(e.target.value)
      }}
      onBlur={() => send(draft)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return
        e.preventDefault()
        send(draft)
      }}
    />
  )
}

export function PeopleFieldFilter({ field, directory }: { field: CustomField; directory: Directory }) {
  const { t } = useLingui()
  const name = `attribute.${field.key}`
  const id = `people-field-${field.key}`
  const value = directory.value(name)
  const refused = directory.refused?.field === name ? directory.refused.detail : undefined
  const onChange = (v: string) => directory.set({ [name]: v })
  return (
    <Field data-invalid={!!refused || undefined}>
      <FieldLabel htmlFor={id}>{field.name}</FieldLabel>
      {field.type === "select" || field.type === "checkbox" ? (
        <PickAttribute
          id={id}
          value={value}
          options={
            field.type === "select"
              ? field.options.map((o) => [o, o])
              : [
                  ["true", t`Yes`],
                  ["false", t`No`],
                ]
          }
          onChange={onChange}
        />
      ) : (
        <ExactValue
          id={id}
          field={field}
          value={value}
          onChange={onChange}
          aria-invalid={!!refused || undefined}
          aria-describedby={refused ? `${id}-error` : undefined}
        />
      )}
      {refused && <FieldError id={`${id}-error`}>{refused}</FieldError>}
    </Field>
  )
}
