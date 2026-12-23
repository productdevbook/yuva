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
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex shrink-0 gap-0.5 overflow-hidden rounded-lg border bg-muted p-0.5", className)}
    >
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className="h-[30px] rounded-lg px-3 text-[13px] font-medium whitespace-nowrap text-ink-quiet outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-[0_0_0_1px_var(--line)] max-sm:h-10"
        >
          {l}
        </button>
      ))}
    </div>
  )
}
