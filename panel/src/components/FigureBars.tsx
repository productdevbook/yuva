import { useLingui } from "@lingui/react/macro"

import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type FigureBar = {
  key: string
  label: string
  title: string
  value?: number
  shown: string
  partial?: boolean
  more?: string[]
}

const TALL = 180
const LABEL = 20

export function FigureBars({
  label,
  bars,
  table,
  heads,
  target,
  loading,
  empty,
}: {
  label: string
  bars: FigureBar[]
  table: boolean
  heads: string[]
  target?: { value: number; label: string }
  loading?: boolean
  empty?: React.ReactNode
}) {
  const { t } = useLingui()
  if (loading)
    return (
      <div className="p-4">
        <Skeleton className="h-[204px] w-full" />
      </div>
    )
  if (bars.every((b) => b.value === undefined)) return <p className="px-4 py-16 text-center text-ink-quiet">{empty}</p>
  if (table) {
    const columns = { gridTemplateColumns: `minmax(0,1fr) repeat(${heads.length - 1}, minmax(0,120px))` }
    return (
      <div role="table" aria-label={label} className="max-h-96 overflow-y-auto">
        <div
          role="row"
          style={columns}
          className="sticky top-0 grid min-h-9 items-center gap-4 bg-card px-4 text-xs leading-4 font-medium text-ink-quiet"
        >
          {heads.map((h, i) => (
            <div key={i} role="columnheader" className={cn("min-w-0 truncate", i > 0 && "text-end")}>
              {h}
            </div>
          ))}
        </div>
        {bars.map((b) => (
          <div key={b.key} role="row" style={columns} className="grid min-h-12 items-center gap-4 border-t px-4">
            <div role="cell" className="min-w-0">
              {b.partial ? t`${b.title}, so far` : b.title}
            </div>
            <div role="cell" className="text-end tabular-nums">
              {b.shown}
            </div>
            {b.more?.map((m, i) => (
              <div key={i} role="cell" className="text-end text-ink-quiet tabular-nums">
                {m}
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  }
  const many = bars.length > 14
  const room = many ? TALL - 4 : TALL - LABEL - 4
  const max = Math.max(1, target?.value ?? 0, ...bars.map((b) => b.value ?? 0))
  const step = many ? Math.ceil(bars.length / 8) : 1
  const height = (v: number) => (v > 0 ? Math.max(2, Math.round((v / max) * room)) : 0)
  return (
    <div className="p-4">
      <div
        role="img"
        aria-label={`${label}: ${bars.map((b) => `${b.title} ${b.shown}`).join(", ")}`}
        className={cn("relative flex items-end border-b px-1", bars.length > 31 ? "gap-0.5" : "gap-2")}
        style={{ height: TALL }}
      >
        {bars.map((b) => (
          <div
            key={b.key}
            className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
          >
            {!many && (
              <span className="text-xs leading-4 whitespace-nowrap text-ink-quiet tabular-nums">{b.shown}</span>
            )}
            <i
              aria-hidden
              className={cn(
                "block w-full max-w-12",
                b.value === undefined
                  ? "rounded border border-dashed border-line-strong"
                  : b.partial
                    ? "rounded-t bg-[repeating-linear-gradient(135deg,var(--brand)_0_4px,var(--brand-tint)_4px_8px)]"
                    : "rounded-t bg-brand"
              )}
              style={{ height: b.value === undefined ? 8 : height(b.value) }}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-pop group-hover:block"
            >
              {b.partial ? t`${b.title}, so far` : b.title}: <b className="font-semibold">{b.shown}</b>
            </span>
          </div>
        ))}
        {target && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-quiet"
            style={{ bottom: height(target.value) }}
          >
            <span className="absolute end-0 bottom-0.5 bg-card px-1 text-xs text-ink-quiet">{target.label}</span>
          </div>
        )}
      </div>
      <div aria-hidden className={cn("flex px-1 pt-1", bars.length > 31 ? "gap-0.5" : "gap-2")}>
        {bars.map((b, i) => (
          <span key={b.key} className="min-w-0 flex-1 text-center text-xs leading-4 text-ink-quiet">
            {i % step === 0 ? b.label : ""}
          </span>
        ))}
      </div>
    </div>
  )
}
