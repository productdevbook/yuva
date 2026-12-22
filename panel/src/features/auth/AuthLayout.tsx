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
    <div className="flex min-h-svh flex-col bg-ground">
      <AuthBar context={context} />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <section className={cn("flex w-full flex-col", wide ? "max-w-[520px]" : "max-w-[400px]")}>
          <div className="mb-6 flex items-center gap-2 text-base font-semibold">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand text-white">
              Y
            </span>
            Yuva
          </div>
          <div className="flex flex-col gap-4">
            {icon}
            <header className="flex flex-col gap-2">
              <h1 className="text-2xl leading-8 font-semibold text-balance">{title}</h1>
              {description && <div className="text-ink-quiet">{description}</div>}
            </header>
            {children}
          </div>
          {band && <div className="mt-6 flex flex-col gap-3 rounded-xl border bg-card p-4">{band}</div>}
          {actions && <div className="mt-6 flex flex-wrap items-center justify-end gap-2">{actions}</div>}
          {footer && (
            <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 text-[13px] text-ink-quiet [&>span]:px-2">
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
