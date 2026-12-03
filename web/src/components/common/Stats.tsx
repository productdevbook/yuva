import { Link, type To } from "react-router"

import { cn } from "@/lib/utils"

export function Stat({
  value,
  label,
  hint,
  hintTone,
  to,
  onClick,
  quiet,
  tone,
  live,
  title,
  testId,
}: {
  value: React.ReactNode
  label: React.ReactNode
  hint?: React.ReactNode
  hintTone?: "bad"
  to?: To
  onClick?: () => void
  quiet?: boolean
  tone?: "brand"
  live?: boolean
  title?: string
  testId?: string
}) {
  const body = (
    <>
      <b
        className={cn(
          "text-detail whitespace-nowrap tabular-nums",
          quiet && "text-muted2",
          tone === "brand" && "text-brand"
        )}
      >
        {value}
      </b>
      <span className="flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
        {live && <span aria-hidden className="size-2 shrink-0 rounded-full bg-ok" />}
        <span className="line-clamp-2 min-w-0 wrap-anywhere">{label}</span>
      </span>
      {hint && !quiet && (
        <span className={cn("text-caption text-faint", hintTone === "bad" && "text-bad")}>{hint}</span>
      )}
    </>
  )
  const className = "flex min-w-0 grow basis-36 flex-col gap-1 border-e border-b border-line-soft px-4 py-4"
  if (to !== undefined)
    return (
      <Link
        to={to}
        onClick={onClick}
        title={title}
        className={cn(className, "outline-none transition-colors hover:bg-subtle focus-visible:bg-subtle")}
        data-testid={testId}
      >
        {body}
      </Link>
    )
  return (
    <div className={className} title={title} data-testid={testId}>
      {body}
    </div>
  )
}

export function Stats({ children, label, testId }: { children: React.ReactNode; label?: string; testId?: string }) {
  return (
    <div className="min-w-0 overflow-hidden">
      <div
        role={label ? "group" : undefined}
        aria-label={label}
        className="-me-px -mb-px flex flex-wrap phone:grid phone:grid-cols-2"
        data-testid={testId}
      >
        {children}
      </div>
    </div>
  )
}

export function StatCard({
  children,
  label,
  testId,
  className,
}: {
  children: React.ReactNode
  label?: string
  testId?: string
  className?: string
}) {
  return (
    <div className={cn("overflow-hidden rounded-lg border bg-background", className)}>
      <Stats label={label} testId={testId}>
        {children}
      </Stats>
    </div>
  )
}

export const chartDots = "bg-subtle bg-dots [&_.recharts-cartesian-axis-line]:stroke-input"
