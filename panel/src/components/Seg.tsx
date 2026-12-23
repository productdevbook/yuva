import { cn } from "@/lib/utils"

export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: (readonly [value: T, label: React.ReactNode])[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("y-seg shrink-0", className)}>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className="whitespace-nowrap"
        >
          {l}
        </button>
      ))}
    </div>
  )
}
