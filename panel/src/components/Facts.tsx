import { cn } from "@/lib/utils"

export function Facts({ rows, end }: { rows: [label: string, value: React.ReactNode][]; end?: boolean }) {
  return (
    <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn("min-w-0 wrap-anywhere", end && "text-end")}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
