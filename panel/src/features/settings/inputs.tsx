import { PickSelect } from "@/components/PickSelect"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type Common = { id: string; label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode }

export function FieldRow({ id, label, hint, error, children }: Common & { children: React.ReactNode }) {
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {error ? <FieldError>{error}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function TextField({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  prefix,
  ...input
}: Common & { value: string; onChange: (value: string) => void; prefix?: string } & Omit<
    React.ComponentProps<typeof Input>,
    "value" | "onChange" | "id" | "prefix"
  >) {
  const props = {
    ...input,
    id,
    value,
    "aria-invalid": !!error || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
  }
  return (
    <FieldRow id={id} label={label} hint={hint} error={error}>
      {prefix ? (
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>{prefix}</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput {...props} />
        </InputGroup>
      ) : (
        <Input {...props} />
      )}
    </FieldRow>
  )
}

export function AreaField({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  ...area
}: Common & { value: string; onChange: (value: string) => void } & Omit<
    React.ComponentProps<typeof Textarea>,
    "value" | "onChange" | "id"
  >) {
  return (
    <FieldRow id={id} label={label} hint={hint} error={error}>
      <Textarea
        {...area}
        id={id}
        value={value}
        aria-invalid={!!error || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldRow>
  )
}

export function PickField<T extends string>({
  id,
  label,
  hint,
  error,
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: Common & {
  value: T | ""
  options: (readonly [value: T, label: string])[]
  onChange: (value: T) => void
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <FieldRow id={id} label={label} hint={hint} error={error}>
      <PickSelect
        id={id}
        value={value}
        options={options.map(([v, l]) => [v, l])}
        onChange={(v) => onChange(v as T)}
        placeholder={placeholder}
        disabled={disabled}
      />
    </FieldRow>
  )
}

export function SwitchField({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
}: Omit<Common, "error"> & { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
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

export function ManyField<T extends string>({
  id,
  label,
  hint,
  error,
  value,
  options,
  onChange,
  disabled,
  list,
}: Common & {
  list?: boolean
  value: T[]
  options: (readonly [value: T, label: React.ReactNode])[]
  onChange: (value: T[]) => void
  disabled?: boolean
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{label}</FieldLegend>
      {options.length > 0 && (
        <div className={cn("flex flex-wrap gap-x-5 gap-y-2.5 overflow-y-auto p-1", list ? "max-h-72" : "max-h-48")}>
          {options.map(([v, l]) => (
            <Field key={v} orientation="horizontal" className={list ? undefined : "w-auto"}>
              <Checkbox
                id={`${id}-${v}`}
                checked={value.includes(v)}
                disabled={disabled}
                onCheckedChange={(on) => onChange(on === true ? [...value, v] : value.filter((x) => x !== v))}
              />
              <FieldLabel htmlFor={`${id}-${v}`}>{l}</FieldLabel>
            </Field>
          ))}
        </div>
      )}
      {error ? <FieldError>{error}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
    </FieldSet>
  )
}
