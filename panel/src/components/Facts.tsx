import { cn } from "@/lib/utils"

export type FactRow = [label: string, value: React.ReactNode, key?: string]

export function Facts({ rows, end = true }: { rows: FactRow[]; end?: boolean }) {
  return (
    <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([label, value, key]) => (
        <div key={key ?? label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn("min-w-0 wrap-anywhere", end && "text-end")}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
