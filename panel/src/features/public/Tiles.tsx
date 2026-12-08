import { useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type Tile = {
  key: string
  value: React.ReactNode
  label: React.ReactNode
  tone?: "good" | "warn" | "late"
  help?: string
}

const TONE = { good: "text-good", warn: "text-warn", late: "text-late" }

export function Tiles({ tiles, loading }: { tiles: Tile[]; loading?: boolean }) {
  const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[tiles.length]
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px bg-border",
        cols ?? "sm:grid-cols-3 xl:grid-cols-6",
        tiles.length % 2 === 1 && "[&>*:last-child]:max-sm:col-span-2"
      )}
    >
      {tiles.map((s) => (
        <div key={s.key} title={s.help} className="flex flex-col-reverse justify-end gap-0.5 bg-background px-4 py-3">
          <dt className="text-xs text-muted-foreground">{s.label}</dt>
          <dd className={cn("text-xl font-medium tabular-nums", s.tone && TONE[s.tone])}>
            {loading ? <Skeleton className="h-7 w-16" /> : s.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]

export function rangeOf(raw: string | null, fallback: Range = 30): Range {
  return RANGES.find((d) => String(d) === raw) ?? fallback
}

export function RangeChoice({ value, onChange }: { value: Range; onChange: (days: Range) => void }) {
  const { t } = useLingui()
  return (
    <Choices
      size="sm"
      label={t`Period`}
      value={String(value)}
      options={RANGES.map((d) => [String(d), t`${d} days`] as const)}
      onChange={(v) => onChange(rangeOf(v))}
    />
  )
}
