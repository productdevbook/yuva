import { cn } from "@/lib/utils"

const TONES = {
  plain: "",
  warn: "border-warn/40",
  late: "border-late/40",
}

export function Box({
  title,
  note,
  text,
  actions,
  head,
  foot,
  tone = "plain",
  id,
  label,
  className,
  children,
}: {
  title?: React.ReactNode
  note?: React.ReactNode
  text?: React.ReactNode
  actions?: React.ReactNode
  head?: React.ReactNode
  foot?: React.ReactNode
  tone?: keyof typeof TONES
  id?: string
  label?: string
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section
      id={id}
      aria-label={label}
      className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card", TONES[tone], className)}
    >
      {(title || head || actions) && (
        <header className="flex min-h-11 flex-col justify-center gap-1 border-b px-4 py-1.5">
          <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-2">
            {title && <h2 className="min-w-0 text-base leading-[22px] font-semibold">{title}</h2>}
            {note !== undefined && note !== null && (
              <span className="min-w-0 text-[13px] text-ink-quiet tabular-nums">{note}</span>
            )}
            {head}
            {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {text && <p className="pb-1 text-[13px] text-ink-quiet">{text}</p>}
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

export function BoxBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("p-4", className)}>{children}</div>
}
