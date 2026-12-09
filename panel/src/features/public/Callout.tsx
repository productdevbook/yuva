import { cn } from "@/lib/utils"

const TONES = {
  warn: "border-warn/40 bg-warn/5 [&_[data-icon]]:bg-warn/15 [&_[data-icon]]:text-warn",
  late: "border-late/40 bg-late/5 [&_[data-icon]]:bg-late/15 [&_[data-icon]]:text-late",
  good: "border-good/40 bg-good/5 [&_[data-icon]]:bg-good/15 [&_[data-icon]]:text-good",
  plain: "bg-band [&_[data-icon]]:bg-muted",
}

export function Callout({
  tone = "warn",
  icon,
  title,
  children,
  actions,
}: {
  tone?: keyof typeof TONES
  icon: React.ReactNode
  title: React.ReactNode
  children?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <section
      role={tone === "late" ? "alert" : undefined}
      className={cn("flex items-start gap-3 rounded-lg border px-4 py-3 text-sm max-md:flex-wrap", TONES[tone])}
    >
      <span data-icon className="grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-4">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium" dir="auto">
          {title}
        </span>
        {children && <span className="text-muted-foreground">{children}</span>}
      </span>
      {actions && <span className="flex flex-wrap items-center gap-2 max-md:ms-10">{actions}</span>}
    </section>
  )
}
