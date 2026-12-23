import { cn } from "@/lib/utils"

export function Card({
  title,
  note,
  text,
  actions,
  footer,
  className,
  children,
  label,
}: {
  title?: React.ReactNode
  note?: React.ReactNode
  text?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  className?: string
  label?: string
  children: React.ReactNode
}) {
  return (
    <section
      aria-label={label}
      className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card", className)}
    >
      {(title || actions) && (
        <header className="flex min-h-11 flex-col justify-center gap-1 border-b px-4 py-1.5">
          <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="flex min-w-0 items-baseline gap-2 text-base leading-[22px] font-semibold">
              {title}
              {note !== undefined && <span className="text-[13px] font-normal text-ink-quiet">{note}</span>}
            </h2>
            <div className="ms-auto flex flex-wrap items-center gap-2 empty:hidden">{actions}</div>
          </div>
          {text && <p className="pb-1 text-[13px] text-ink-quiet">{text}</p>}
        </header>
      )}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {footer && (
        <footer className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2 text-[13px] text-ink-quiet">
          {footer}
        </footer>
      )}
    </section>
  )
}

export function Flush({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 [&>div]:rounded-none [&>div]:border-x-0 [&>div]:border-y-0">{children}</div>
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("p-4", className)}>{children}</div>
}
