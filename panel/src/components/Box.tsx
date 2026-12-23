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
    <section id={id} aria-label={label} className={cn("y-cd flex flex-col", TONES[tone], className)}>
      {(title || head || actions) && (
        <div className="y-ch flex-wrap">
          {title && <h2>{title}</h2>}
          {note !== undefined && note !== null && <span className="y-n">{note}</span>}
          {head}
          {actions && <span className="y-ac flex-wrap">{actions}</span>}
        </div>
      )}
      {text && <p className="y-s13 y-q px-4 pt-3">{text}</p>}
      {children}
      {foot && <div className="y-cf y-s13 y-q flex-wrap">{foot}</div>}
    </section>
  )
}

export function BoxBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("y-cb", className)}>{children}</div>
}
