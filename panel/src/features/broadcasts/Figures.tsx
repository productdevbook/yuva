import { cn } from "@/lib/utils"

export type FigureItem = { key: string; label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode }

export function Figures({ items, className }: { items: FigureItem[]; className?: string }) {
  return (
    <section
      className={cn(
        "grid min-w-0 overflow-hidden rounded-xl border bg-card sm:grid-cols-(--figs) max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0",
        className
      )}
      style={{ "--figs": `repeat(${items.length}, minmax(0, 1fr))` } as React.CSSProperties}
    >
      {items.map((f) => (
        <div
          key={f.key}
          className="flex min-w-0 flex-col gap-0.5 p-4 not-first:border-t sm:not-first:border-s sm:not-first:border-t-0"
        >
          <span className="text-[13px] text-ink-quiet">{f.label}</span>
          <span className="text-2xl leading-8 font-semibold tabular-nums">{f.value}</span>
          {f.note && <span className="text-[13px] text-ink-quiet">{f.note}</span>}
        </div>
      ))}
    </section>
  )
}
