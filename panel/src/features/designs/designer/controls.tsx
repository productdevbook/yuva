import { Trans, useLingui } from "@lingui/react/macro"
import { useId, useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { validUrl } from "@/features/designs/doc"

export function Part({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t px-4 py-5 first:border-t-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      <FieldGroup>{children}</FieldGroup>
    </section>
  )
}

export function SwitchField({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (v: boolean) => void
}) {
  const id = useId()
  return (
    <Field orientation="horizontal" data-disabled={disabled || undefined}>
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {hint && <FieldDescription>{hint}</FieldDescription>}
      </FieldContent>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </Field>
  )
}

export function PickField<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  value: T
  options: [value: T, label: string][]
  onChange: (v: T) => void
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <PickSelect id={id} value={value} options={options} onChange={(v) => onChange(v as T)} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "px",
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
}) {
  return (
    <Field>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <Slider
        aria-label={label}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : (v as number))}
      />
    </Field>
  )
}

export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number | undefined
  min: number
  max: number
  onChange: (v: number) => void
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value ?? ""}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
        }}
      />
    </Field>
  )
}

export function UrlField({
  label,
  value,
  required,
  onChange,
}: {
  label: React.ReactNode
  value: string | undefined
  required?: boolean
  onChange: (v: string | undefined) => void
}) {
  const { t } = useLingui()
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? value ?? ""
  const missing = !!required && shown === ""
  const wrong = missing || (shown !== "" && !validUrl(shown))
  return (
    <Field data-invalid={wrong || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        dir="ltr"
        inputMode="url"
        spellCheck={false}
        value={shown}
        placeholder="https://"
        aria-invalid={wrong || undefined}
        onChange={(e) => {
          const next = e.target.value
          setTyped(next)
          if (validUrl(next)) onChange(next.trim())
          else if (next === "" && !required) onChange(undefined)
        }}
        onBlur={() => !wrong && setTyped(null)}
      />
      {wrong && (
        <FieldError>
          {missing ? t`A button needs a link.` : <Trans>Links start with https://, http://, mailto: or tel:.</Trans>}
        </FieldError>
      )}
    </Field>
  )
}
