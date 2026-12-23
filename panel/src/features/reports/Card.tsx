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
    <section aria-label={label} className={cn("y-cd flex min-w-0 flex-col", className)}>
      {(title || actions) && (
        <div className="y-ch y-wrap py-1.5">
          <h2 className="flex min-w-0 items-baseline gap-2">
            {title}
            {note !== undefined && <span className="y-n font-normal">{note}</span>}
          </h2>
          <span className="y-ac empty:hidden">{actions}</span>
        </div>
      )}
      {text && <p className="y-s13 y-q px-4 pt-3">{text}</p>}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {footer && <div className="y-cf y-wrap y-s13 y-q py-2">{footer}</div>}
    </section>
  )
}

export function Flush({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 [&>div]:rounded-none [&>div]:border-x-0 [&>div]:border-y-0">{children}</div>
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("p-4", className)}>{children}</div>
}
