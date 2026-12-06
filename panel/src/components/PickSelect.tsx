import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export function PickSelect({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: {
  id?: string
  label?: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <Select
      items={options.map(([v, l]) => ({ value: v, label: l }))}
      value={value || null}
      disabled={disabled}
      onValueChange={(v) => v !== null && onChange(v)}
    >
      <SelectTrigger id={id} aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder={placeholder} className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
