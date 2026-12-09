import { Change } from "@/components/Change"
import type { Stat } from "@/components/Stats"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function StatTiles({ stats, loading, label }: { stats: Stat[]; loading?: boolean; label: string }) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-2 overflow-hidden rounded-[10px] border sm:grid-cols-4 xl:grid-cols-7 [&>li]:-me-px [&>li]:-mb-px [&>li]:border-e [&>li]:border-b"
    >
      {stats.map((s) => {
        const body = (
          <>
            <span className="line-clamp-2 text-[13px] text-muted-foreground">{s.label}</span>
            {loading ? (
              <Skeleton className="h-7 w-16" />
            ) : (
              <span className="text-2xl font-medium tabular-nums">{s.value}</span>
            )}
            {!loading && (
              <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <Change value={Math.round((s.change ?? 0) * 100) / 100} goodDown={s.goodDown} title={s.changeNote} />
                {s.note}
              </span>
            )}
          </>
        )
        const box = "flex h-full w-full flex-col gap-1 p-3.5 text-start"
        return (
          <li key={s.key} title={s.help} className="min-w-0">
            {s.onPick ? (
              <button
                type="button"
                aria-pressed={s.picked}
                onClick={s.onPick}
                className={cn(
                  box,
                  "relative outline-none hover:bg-muted/50 focus-visible:bg-muted",
                  s.picked && "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary"
                )}
              >
                {body}
              </button>
            ) : (
              <div className={box}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
