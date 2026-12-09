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
    <div className="flex min-h-svh flex-col bg-band">
      <AuthBar context={context} />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:py-12">
        <section
          className={cn(
            "flex w-full flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs",
            wide ? "max-w-lg" : "max-w-sm"
          )}
        >
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            {icon}
            <header className="flex flex-col gap-1.5">
              <h1 className="text-xl leading-snug font-medium text-balance">{title}</h1>
              {description && <div className="text-[15px] text-muted-foreground">{description}</div>}
            </header>
            {children}
          </div>
          {band && <div className="flex flex-col gap-3 border-t bg-band p-5 sm:px-6">{band}</div>}
          {actions && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-4 sm:px-6">{actions}</div>
          )}
          {footer && (
            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-3 py-2 text-sm [&>span]:px-2">
              {footer}
            </footer>
          )}
        </section>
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
