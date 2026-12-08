import { cn } from "@/lib/utils"

export function Count({ n, className }: { n: React.ReactNode; className?: string }) {
  return (
    <span className={cn("rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums", className)}>
      {n}
    </span>
  )
}

export function Box({
  title,
  bar,
  icon,
  count,
  side,
  foot,
  label,
  className,
  children,
}: {
  title?: React.ReactNode
  bar?: React.ReactNode
  icon?: React.ReactNode
  count?: React.ReactNode
  side?: React.ReactNode
  foot?: React.ReactNode
  label?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section aria-label={label} className={cn("flex min-w-0 flex-col overflow-hidden rounded-lg border", className)}>
      {(title !== undefined || bar) && (
        <header className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-band px-4 py-2 text-sm">
          {icon && <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>}
          {bar ?? <h2 className="font-medium">{title}</h2>}
          {count !== undefined && <Count n={count} />}
          {side && <div className="ms-auto flex flex-wrap items-center gap-2 text-muted-foreground">{side}</div>}
        </header>
      )}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {foot && (
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t bg-band px-4 py-2 text-xs text-muted-foreground">
          {foot}
        </footer>
      )}
    </section>
  )
}

export function BoxRows({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-col divide-y">
      {children}
    </ul>
  )
}

export function BoxRow({
  icon,
  title,
  text,
  action,
  tone,
}: {
  icon?: React.ReactNode
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
  tone?: "warn" | "late"
}) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm max-sm:flex-wrap">
      {icon && (
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full bg-muted [&_svg]:size-4",
            tone === "late" && "bg-late/10 text-late",
            tone === "warn" && "bg-warn/10 text-warn"
          )}
        >
          {icon}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium" dir="auto">
          {title}
        </span>
        {text && <span className="text-muted-foreground">{text}</span>}
      </span>
      {action && <span className="flex shrink-0 items-center gap-2 max-sm:ms-10">{action}</span>}
    </li>
  )
}
