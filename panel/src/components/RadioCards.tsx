import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export function RadioCards<T extends string>({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: { value: T; title: React.ReactNode; hint: React.ReactNode; disabled?: boolean }[]
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup aria-label={label} value={value} disabled={disabled} onValueChange={(v) => onChange(v as T)}>
      {options.map((o) => (
        <FieldLabel key={o.value} htmlFor={`${id}-${o.value}`}>
          <Field orientation="horizontal" data-disabled={o.disabled || undefined}>
            <FieldContent>
              <FieldTitle>{o.title}</FieldTitle>
              <FieldDescription>{o.hint}</FieldDescription>
            </FieldContent>
            <RadioGroupItem id={`${id}-${o.value}`} value={o.value} disabled={o.disabled} />
          </Field>
        </FieldLabel>
      ))}
    </RadioGroup>
  )
}
