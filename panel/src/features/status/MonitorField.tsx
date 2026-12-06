import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function MonitorField({
  id,
  label,
  hint,
  error,
  ...input
}: Omit<React.ComponentProps<typeof Input>, "onChange"> & {
  id: string
  label: React.ReactNode
  hint?: React.ReactNode
  error?: string
  onChange: (value: string) => void
}) {
  const { onChange, ...rest } = input
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} aria-invalid={!!error || undefined} onChange={(e) => onChange(e.target.value)} {...rest} />
      {error ? <FieldError>{error}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}
