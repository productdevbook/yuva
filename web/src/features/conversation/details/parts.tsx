import { cn } from "@/lib/utils"

export function Section({
  title,
  action,
  className,
  testId,
  children,
}: {
  title: React.ReactNode
  action?: React.ReactNode
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex flex-col gap-2 text-small", className)} data-testid={testId}>
      <div className="flex min-h-6 items-center gap-2">
        <h2 className="m-0 min-w-0 flex-1 truncate text-body font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Setting({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}
