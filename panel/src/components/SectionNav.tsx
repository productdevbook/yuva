import { useLingui } from "@lingui/react/macro"

import { Side } from "@/components/Side"
import { cn } from "@/lib/utils"

export function SectionNav<T extends string>({
  title,
  value,
  items,
  onChange,
}: {
  title: string
  value: T
  items: (readonly [value: T, label: React.ReactNode, count?: number])[]
  onChange: (value: T) => void
}) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Side title={title}>
      <nav aria-label={title} className="-mx-2 flex flex-col">
        {items.map(([v, label, count]) => (
          <button
            key={v}
            type="button"
            aria-current={v === value ? "page" : undefined}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
              v === value && "bg-muted font-medium"
            )}
            onClick={() => onChange(v)}
          >
            <span className="flex-1 truncate">{label}</span>
            {!!count && <span className="text-muted-foreground tabular-nums">{number.format(count)}</span>}
          </button>
        ))}
      </nav>
    </Side>
  )
}
