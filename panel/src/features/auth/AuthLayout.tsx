import { AuthBar } from "@/features/auth/AuthBar"
import { cn } from "@/lib/utils"

export function AuthLayout({
  title,
  description,
  context,
  icon,
  band,
  actions,
  footer,
  wide,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  context?: React.ReactNode
  icon?: React.ReactNode
  band?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
  children?: React.ReactNode
}) {
  return (
    <div className="y-auth">
      <AuthBar context={context} />
      <main className={cn("y-box", wide && "max-w-[520px]")}>
        <div className="y-logo">
          <i aria-hidden>Y</i>
          Yuva
        </div>
        {icon && <div className="mb-4">{icon}</div>}
        <h1 className="text-balance">{title}</h1>
        {description && <div className="y-q y-mt8">{description}</div>}
        {children && <div className="y-mt16 flex flex-col gap-4">{children}</div>}
        {band && <div className="y-cd y-cb y-mt16 flex flex-col gap-3">{band}</div>}
        {actions && <div className="y-row y-wrap y-mt16 justify-end">{actions}</div>}
        {footer && <footer className="y-row y-wrap y-mt16 justify-between y-s13 y-q">{footer}</footer>}
      </main>
    </div>
  )
}

export function StateIcon({ tone, children }: { tone: "good" | "late" | "plain"; children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 place-items-center rounded-full [&_svg]:size-5",
        tone === "good" && "bg-good/10 text-good",
        tone === "late" && "bg-late/10 text-late",
        tone === "plain" && "bg-muted text-muted-foreground"
      )}
    >
      {children}
    </span>
  )
}

export function Pair({ from }: { from: React.ReactNode }) {
  return (
    <div aria-hidden className="flex items-center gap-2">
      {from}
      <span className="w-8 border-t-2 border-dashed" />
      <img src="/favicon.svg" alt="" className="size-10" />
    </div>
  )
}
