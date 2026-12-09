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
      className={cn("flex min-w-0 flex-col overflow-hidden rounded-[10px] border", className)}
    >
      {(title || actions) && (
        <header className="flex flex-col gap-1 px-4 pt-3.5 pb-3 sm:px-[18px]">
          <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="flex min-w-0 items-baseline gap-2 text-[15px] font-medium">
              {title}
              {note !== undefined && <span className="text-[13px] font-normal text-muted-foreground">{note}</span>}
            </h2>
            <div className="ms-auto flex flex-wrap items-center gap-2 empty:hidden">{actions}</div>
          </div>
          {text && <p className="text-[13px] text-muted-foreground">{text}</p>}
        </header>
      )}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {footer && (
        <footer className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 border-t bg-band px-4 py-1.5 text-[13px] text-muted-foreground sm:px-[18px]">
          {footer}
        </footer>
      )}
    </section>
  )
}

export function Flush({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 [&>div]:rounded-none [&>div]:border-x-0 [&>div]:border-b-0">{children}</div>
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("px-4 pb-4 sm:px-[18px]", className)}>{children}</div>
}
