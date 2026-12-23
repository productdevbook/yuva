import { cn } from "@/lib/utils"

export type BarRow = {
  key: string
  label: React.ReactNode
  value: number
  shown: React.ReactNode
  onPick?: () => void
  help?: string
}

export function Bars({ rows, label, ruled }: { rows: BarRow[]; label: string; ruled?: boolean }) {
  const most = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul aria-label={label} className="flex flex-col">
      {rows.map((r) => {
        const width = `${Math.max(1, (r.value / most) * 100)}%`
        const body = (
          <>
            <span className="truncate text-start" dir="auto">
              {r.label}
            </span>
            {ruled ? (
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-neutral-tint">
                <span className="block h-full rounded-full bg-brand" style={{ width }} />
              </span>
            ) : (
              <span aria-hidden className="h-2">
                <span className="block h-full rounded-e-full bg-chart-2" style={{ width }} />
              </span>
            )}
            <span className={cn("text-end whitespace-nowrap tabular-nums", ruled && "font-semibold")}>{r.shown}</span>
          </>
        )
        const row = ruled
          ? "grid min-h-11 w-full grid-cols-[minmax(0,1fr)_minmax(80px,2fr)_auto] items-center gap-4 px-4"
          : "grid w-full grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 rounded-md py-1.5 text-sm"
        return (
          <li key={r.key} className={cn(ruled && "border-t first:border-t-0")}>
            {r.onPick ? (
              <button
                type="button"
                title={r.help}
                onClick={r.onPick}
                className={cn(
                  row,
                  "outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  ruled ? "hover:bg-hover focus-visible:ring-inset" : "hover:bg-muted/60"
                )}
              >
                {body}
              </button>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
