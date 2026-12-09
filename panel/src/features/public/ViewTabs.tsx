import { Count } from "@/features/public/Box"
import { cn } from "@/lib/utils"

export function ViewTabs<T extends string>({
  label,
  value,
  views,
  onChange,
}: {
  label: string
  value: T
  views: (readonly [value: T, label: React.ReactNode, count?: number])[]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex min-w-0 items-center gap-0.5 overflow-x-auto px-1">
      {views.map(([v, name, n]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:h-10",
            v === value && "font-medium text-foreground"
          )}
        >
          {name}
          {n !== undefined && <Count n={n} className={cn(v === value && "bg-foreground/10")} />}
        </button>
      ))}
    </div>
  )
}
