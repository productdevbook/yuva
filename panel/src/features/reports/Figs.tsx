import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type Figure = {
  key: string
  label: React.ReactNode
  value: React.ReactNode
  note?: React.ReactNode
  delta?: React.ReactNode
  help?: string
}

export function FigureCard({
  label,
  figures,
  picked,
  onPick,
  loading,
  note,
  actions,
  children,
}: {
  label: string
  figures: Figure[]
  picked?: string
  onPick?: (key: string) => void
  loading?: boolean
  note?: React.ReactNode
  actions?: React.ReactNode
  children: (table: boolean) => React.ReactNode
}) {
  const [table, setTable] = useState(false)
  return (
    <section aria-label={label} className="y-cd">
      <div
        role={onPick ? "tablist" : undefined}
        aria-label={onPick ? label : undefined}
        className="y-figs"
        style={{ "--n": figures.length } as React.CSSProperties}
      >
        {figures.map((f) => {
          const body = (
            <>
              <span className="y-lb block">{f.label}</span>
              {loading ? (
                <Skeleton className="my-1 h-6 w-20" />
              ) : (
                <span className="y-v flex flex-wrap items-baseline gap-x-2">
                  <span className="tabular-nums">{f.value}</span>
                  {f.delta}
                </span>
              )}
              {!loading && f.note && <span className="y-cmp block">{f.note}</span>}
            </>
          )
          return onPick ? (
            <button
              key={f.key}
              type="button"
              role="tab"
              title={f.help}
              aria-selected={f.key === picked}
              onClick={() => onPick(f.key)}
              className="y-fig min-w-0"
            >
              {body}
            </button>
          ) : (
            <div key={f.key} title={f.help} className="y-fig min-w-0">
              {body}
            </div>
          )
        })}
      </div>
      {children(table)}
      <div className="y-cf y-wrap">
        <span className="y-s13 y-q y-grow">{note}</span>
        <span className="y-ac">
          {actions}
          <button type="button" className="y-lk y-s13" onClick={() => setTable(!table)}>
            {table ? <Trans>Show as a chart</Trans> : <Trans>Show as a table</Trans>}
          </button>
        </span>
      </div>
    </section>
  )
}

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
      <div className="y-chart">
        <Skeleton className="h-[204px] w-full" />
      </div>
    )
  if (bars.every((b) => b.value === undefined)) return <p className="y-q px-4 py-16 text-center">{empty}</p>
  if (table) {
    const cols = { "--cols": `minmax(0,1fr) repeat(${heads.length - 1}, 120px)` } as React.CSSProperties
    return (
      <div role="table" aria-label={label} className="y-tb max-h-96 overflow-y-auto">
        <div role="row" style={cols} className="y-tr y-hd">
          {heads.map((h, i) => (
            <div key={i} role="columnheader" className={cn("y-c", i > 0 && "y-num")}>
              {h}
            </div>
          ))}
        </div>
        {bars.map((b) => (
          <div key={b.key} role="row" style={cols} className="y-tr">
            <div role="cell" className="y-c">
              {b.partial ? t`${b.title}, so far` : b.title}
            </div>
            <div role="cell" className="y-c y-num">
              {b.shown}
            </div>
            {b.more?.map((m, i) => (
              <div key={i} role="cell" className="y-c y-num y-q">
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
  const gap = bars.length > 31 ? { gap: 2 } : undefined
  return (
    <div className="y-chart">
      <div
        role="img"
        aria-label={`${label}: ${bars.map((b) => `${b.title} ${b.shown}`).join(", ")}`}
        className="y-cbars relative"
        style={gap}
      >
        {bars.map((b) => (
          <div key={b.key} className="y-cb1 group relative">
            {!many && <span className="whitespace-nowrap tabular-nums">{b.shown}</span>}
            <i
              aria-hidden
              className={cn(b.value === undefined ? "y-none" : b.partial && "y-hat")}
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
      <div aria-hidden className="y-clabels" style={gap}>
        {bars.map((b, i) => (
          <span key={b.key}>{i % step === 0 ? b.label : ""}</span>
        ))}
      </div>
    </div>
  )
}

export type Rank = {
  key: string
  label: React.ReactNode
  value: number
  shown: React.ReactNode
  onPick?: () => void
}

export function Ranks({ label, rows }: { label: string; rows: Rank[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div role="group" aria-label={label}>
      {rows.map((r) => {
        const body = (
          <>
            <span className="y-el text-start" dir="auto">
              {r.label}
            </span>
            <span aria-hidden className="y-bar">
              <i style={{ width: `${Math.round((r.value / max) * 100)}%` }} />
            </span>
            <span className="y-b6 text-end tabular-nums">{r.shown}</span>
          </>
        )
        return r.onPick ? (
          <button key={r.key} type="button" onClick={r.onPick} className="y-rk w-full hover:bg-(--noz)">
            {body}
          </button>
        ) : (
          <div key={r.key} className="y-rk">
            {body}
          </div>
        )
      })}
    </div>
  )
}
