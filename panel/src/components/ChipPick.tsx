import { Button } from "@/components/ui/button"

export function ChipPick<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T | T[]
  options: (readonly [T, React.ReactNode])[]
  onChange: (value: T) => void
}) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : v === value)
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map(([v, l]) => (
        <Button
          key={v}
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={on(v)}
          className="max-sm:h-9 aria-pressed:border-brand aria-pressed:bg-brand-tint aria-pressed:text-brand-ink"
          onClick={() => onChange(v)}
        >
          {l}
        </Button>
      ))}
    </div>
  )
}
