import { cn } from "@/lib/utils"

const TONES = {
  plain: "",
  warn: "border-warn/40",
  late: "border-late/40",
}

export function Box({
  title,
  note,
  actions,
  head,
  foot,
  tone = "plain",
  id,
  className,
  children,
}: {
  title?: React.ReactNode
  note?: React.ReactNode
  actions?: React.ReactNode
  head?: React.ReactNode
  foot?: React.ReactNode
  tone?: keyof typeof TONES
  id?: string
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section id={id} className={cn("min-w-0 overflow-hidden rounded-xl border bg-card", TONES[tone], className)}>
      {(title || head) && (
        <header className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-2 border-b px-4 py-2">
          {title && <h2 className="text-base leading-[22px] font-semibold">{title}</h2>}
          {note && <span className="min-w-0 text-[13px] text-ink-quiet">{note}</span>}
          {head}
          {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
      {foot && (
        <footer className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2 text-[13px] text-ink-quiet">
          {foot}
        </footer>
      )}
    </section>
  )
}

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
