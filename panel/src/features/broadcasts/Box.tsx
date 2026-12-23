export { Box } from "@/components/Box"

import { cn } from "@/lib/utils"

export function BoxTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="[&_tbody_tr:last-child]:border-b-0 [&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th]:h-10 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:ps-4 [&_th:last-child]:pe-4">
      {children}
    </div>
  )
}

export function Flush({ children }: { children: React.ReactNode }) {
  return <div className="[&>div]:rounded-none [&>div]:border-0">{children}</div>
}

export function Meter({ value, limit, tone = "chart" }: { value: number; limit: number; tone?: "good" | "chart" }) {
  const share = limit > 0 ? Math.min(1, value / limit) : 0
  return (
    <span aria-hidden className="relative block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span
        className={cn("absolute inset-y-0 start-0 rounded-full", tone === "good" ? "bg-good" : "bg-chart-1")}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  )
}
