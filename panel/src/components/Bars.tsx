export type BarRow = {
  key: string
  label: React.ReactNode
  value: number
  shown: React.ReactNode
  onPick?: () => void
  help?: string
}

export function Bars({ rows, label }: { rows: BarRow[]; label: string }) {
  const most = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul aria-label={label} className="flex flex-col">
      {rows.map((r) => {
        const body = (
          <>
            <span className="truncate text-start" dir="auto">
              {r.label}
            </span>
            <span aria-hidden className="h-2">
              <span
                className="block h-full rounded-e-full bg-chart-2"
                style={{ width: `${Math.max(1, (r.value / most) * 100)}%` }}
              />
            </span>
            <span className="text-end whitespace-nowrap tabular-nums">{r.shown}</span>
          </>
        )
        const row = "grid w-full grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 rounded-md py-1.5 text-sm"
        return (
          <li key={r.key}>
            {r.onPick ? (
              <button
                type="button"
                title={r.help}
                onClick={r.onPick}
                className={`${row} outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring`}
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
