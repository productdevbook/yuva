import { cn } from "@/lib/utils"

export function AccountBox({
  title,
  text,
  foot,
  danger,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  foot?: React.ReactNode
  danger?: boolean
  children?: React.ReactNode
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card", danger && "border-late/30")}>
      <header className="flex flex-col gap-1 p-4 sm:px-5">
        <h2 className="font-medium">{title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </header>
      {children && <ul className="divide-y border-t">{children}</ul>}
      {foot && (
        <footer
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:px-5",
            danger ? "bg-late/5" : "bg-band"
          )}
        >
          {foot}
        </footer>
      )}
    </section>
  )
}

export function AccountRow({
  icon,
  title,
  text,
  end,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  text?: React.ReactNode
  end?: React.ReactNode
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      {icon}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{title}</div>
        {text && <div className="text-sm text-muted-foreground">{text}</div>}
      </div>
      {end && <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">{end}</div>}
    </li>
  )
}

export function RowIcon({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4"
    >
      {children}
    </span>
  )
}
