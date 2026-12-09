import { useLingui } from "@lingui/react/macro"

import { cn } from "@/lib/utils"

export function CountTabs<T extends string>({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: T
  items: (readonly [value: T, label: React.ReactNode, count?: number])[]
  onChange: (value: T) => void
}) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <div
      role="group"
      aria-label={label}
      className="-my-1 flex min-w-0 items-center gap-4 overflow-x-auto py-1 [scrollbar-width:none]"
    >
      {items.map(([v, name, count]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-10",
            v === value ? "font-medium" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {name}
          {count !== undefined && count > 0 && (
            <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium text-foreground tabular-nums">
              {number.format(count)}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
