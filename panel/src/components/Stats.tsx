import { Change } from "@/components/Change"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type Stat = {
  key: string
  label: React.ReactNode
  help?: string
  value: React.ReactNode
  change?: number
  goodDown?: boolean
  changeNote?: string
  note?: React.ReactNode
  onPick?: () => void
  picked?: boolean
}

function Value({ stat, loading }: { stat: Stat; loading?: boolean }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-sm text-muted-foreground">{stat.label}</span>
      {loading ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl font-semibold tabular-nums">{stat.value}</span>
          <Change value={Math.round((stat.change ?? 0) * 100) / 100} goodDown={stat.goodDown} title={stat.changeNote} />
        </span>
      )}
      {stat.note && !loading && <span className="text-xs text-muted-foreground">{stat.note}</span>}
    </span>
  )
}

function FocalStats({ main, rest, loading }: { main: Stat; rest: Stat[]; loading?: boolean }) {
  return (
    <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[1fr_auto] lg:items-end">
      <div className="flex flex-col gap-1" title={main.help}>
        <span className="text-sm text-muted-foreground">{main.label}</span>
        {loading ? (
          <Skeleton className="h-10 w-28" />
        ) : (
          <span className="flex items-baseline gap-3">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">{main.value}</span>
            <Change
              value={Math.round((main.change ?? 0) * 100) / 100}
              goodDown={main.goodDown}
              title={main.changeNote}
            />
          </span>
        )}
      </div>
      <dl className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2 lg:w-[28rem]">
        {rest.map((s) => (
          <div key={s.key} title={s.help} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{s.label}</dt>
            <dd className="flex items-baseline gap-2">
              {loading ? (
                <Skeleton className="h-4 w-10" />
              ) : (
                <>
                  <span className="font-semibold tabular-nums">{s.value}</span>
                  <Change value={Math.round((s.change ?? 0) * 100) / 100} goodDown={s.goodDown} title={s.changeNote} />
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function Stats({ stats, loading, focal }: { stats: Stat[]; loading?: boolean; focal?: string }) {
  const main = focal ? stats.find((s) => s.key === focal) : undefined
  if (main) return <FocalStats main={main} rest={stats.filter((s) => s !== main)} loading={loading} />
  return (
    <ul className="flex flex-wrap gap-x-8 gap-y-4">
      {stats.map((s) => (
        <li key={s.key} title={s.help}>
          {s.onPick ? (
            <button
              type="button"
              aria-pressed={s.picked}
              onClick={s.onPick}
              className={cn(
                "block border-b-2 border-transparent pb-1.5 text-start outline-none hover:border-border focus-visible:border-ring",
                s.picked && "border-chart-1 hover:border-chart-1"
              )}
            >
              <Value stat={s} loading={loading} />
            </button>
          ) : (
            <Value stat={s} loading={loading} />
          )}
        </li>
      ))}
    </ul>
  )
}
