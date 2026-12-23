export type FigureItem = { key: string; label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode }

export function Figures({ items, label }: { items: FigureItem[]; label?: string }) {
  return (
    <section className="y-cd" aria-label={label}>
      <div className="y-figs max-sm:grid-cols-1!" style={{ "--n": items.length } as React.CSSProperties}>
        {items.map((f) => (
          <div key={f.key} className="y-fig min-w-0">
            <p className="y-lb">{f.label}</p>
            <p className="y-v tabular-nums">{f.value}</p>
            {f.note && <p className="y-cmp">{f.note}</p>}
          </div>
        ))}
      </div>
    </section>
  )
}
