import { Trans } from "@lingui/react/macro"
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
  const n = figures.length
  const cols = { "--cols-sm": n <= 4 ? n : Math.ceil(n / 2), "--cols-xl": n } as React.CSSProperties
  return (
    <section aria-label={label} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div
        style={cols}
        className="grid grid-cols-2 overflow-hidden border-b sm:grid-cols-[repeat(var(--cols-sm),minmax(0,1fr))] xl:grid-cols-[repeat(var(--cols-xl),minmax(0,1fr))]"
      >
        {figures.map((f) => {
          const on = f.key === picked
          const body = (
            <>
              <span className="text-[13px] leading-[18px] text-ink-quiet">{f.label}</span>
              {loading ? (
                <Skeleton className="my-1 h-6 w-20" />
              ) : (
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-2xl leading-8 font-semibold tracking-[-0.01em] tabular-nums">{f.value}</span>
                  {f.delta}
                </span>
              )}
              {!loading && f.note && <span className="text-[13px] leading-[18px] text-ink-quiet">{f.note}</span>}
            </>
          )
          const look = "relative -me-px -mb-px flex min-w-0 flex-col border-e border-b p-4 text-start"
          return onPick ? (
            <button
              key={f.key}
              type="button"
              title={f.help}
              aria-pressed={on}
              onClick={() => onPick(f.key)}
              className={cn(
                look,
                "outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                on && "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand"
              )}
            >
              {body}
            </button>
          ) : (
            <div key={f.key} title={f.help} className={look}>
              {body}
            </div>
          )
        })}
      </div>
      {children(table)}
      <footer className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2 text-[13px] text-ink-quiet">
        <span className="min-w-0 flex-1">{note}</span>
        <span className="ms-auto flex flex-wrap items-center gap-2">
          {actions}
          <button
            type="button"
            onClick={() => setTable(!table)}
            className="min-h-8 rounded font-medium text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11"
          >
            {table ? <Trans>Show as a chart</Trans> : <Trans>Show as a table</Trans>}
          </button>
        </span>
      </footer>
    </section>
  )
}
