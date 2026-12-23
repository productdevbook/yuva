import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon, type LucideIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { cn } from "@/lib/utils"

export function Section({
  icon: Icon,
  title,
  to,
  wide,
  children,
}: {
  icon: LucideIcon
  title: React.ReactNode
  to: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card", wide && "md:col-span-2")}>
      <header className="flex min-h-11 items-center gap-2 border-b px-4">
        <Icon aria-hidden className="size-4 text-ink-quiet" />
        <h2 className="text-base leading-[22px] font-semibold">{title}</h2>
        <Link
          to={to}
          className="ms-auto flex items-center gap-0.5 text-[13px] font-medium text-link hover:underline max-md:-my-2 max-md:h-10"
        >
          <Trans>All</Trans>
          <ChevronRightIcon aria-hidden className="size-3.5 rtl:rotate-180" />
        </Link>
      </header>
      <div className="flex flex-1 flex-col gap-2 p-4">{children}</div>
    </section>
  )
}

export function Figure({ value, label, delta }: { value: string; label: React.ReactNode; delta?: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="flex items-baseline gap-2">
        <span className="text-2xl font-medium tabular-nums">{value}</span>
        {delta}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  )
}

export function Row({
  to,
  label,
  value,
  tone,
}: {
  to: string
  label: React.ReactNode
  value: React.ReactNode
  tone?: string
}) {
  return (
    <Link to={to} className="-mx-2 flex items-baseline gap-3 rounded-md px-2 py-1 hover:bg-muted">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn("shrink-0 text-muted-foreground", tone)}>{value}</span>
    </Link>
  )
}
