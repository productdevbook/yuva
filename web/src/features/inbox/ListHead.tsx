import { useLingui } from "@lingui/react/macro"

import { useScrollFade } from "@/components/common/useScrollFade"
import { cn } from "@/lib/utils"

type TabItem<T extends string> = {
  value: T
  label: React.ReactNode
  count?: number
  title?: string
  testId?: string
}

export function ViewChips<T extends string>({
  value,
  onChange,
  items,
  label,
  className,
}: {
  value: T | null
  onChange: (value: T) => void
  items: readonly TabItem<T>[]
  label: string
  className?: string
}) {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const scroll = useScrollFade<HTMLDivElement>(value, items.length)
  return (
    <div
      {...scroll}
      role="toolbar"
      aria-label={label}
      className={cn(
        "flex gap-1.5 overflow-x-auto px-3 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className
      )}
      data-testid="page-tabs"
    >
      {items.map((it) => {
        const on = it.value === value
        return (
          <button
            key={it.value}
            type="button"
            aria-pressed={on}
            title={it.title}
            onClick={() => onChange(it.value)}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-small whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              on
                ? "border-foreground bg-foreground text-background"
                : "bg-card text-muted-foreground hover:text-foreground"
            )}
            data-testid={it.testId}
          >
            {it.label}
            {!!it.count && <span className="font-mono tabular-nums">{fmt.format(it.count)}</span>}
          </button>
        )
      })}
    </div>
  )
}
