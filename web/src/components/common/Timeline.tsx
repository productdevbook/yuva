import { cn } from "@/lib/utils"

export function Timeline({
  label,
  className,
  testId,
  children,
}: {
  label?: string
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <ol aria-label={label} className={cn("m-0 flex list-none flex-col p-0", className)} data-testid={testId}>
      {children}
    </ol>
  )
}

export function TimelineItem({
  marker,
  meta,
  action,
  testId,
  children,
}: {
  marker: React.ReactNode
  meta: React.ReactNode
  action?: React.ReactNode
  testId?: string
  children?: React.ReactNode
}) {
  return (
    <li className="group/item relative flex gap-3 pb-4 last:pb-0" data-testid={testId}>
      <span className="flex w-4.5 shrink-0 flex-col items-center" aria-hidden>
        <span className="flex size-4.5 shrink-0 items-center justify-center">{marker}</span>
        <span className="mt-1 w-px flex-1 bg-hairline group-last/item:hidden" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-h-4.5 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-muted-foreground">
          {meta}
          {action && <span className="ms-auto flex shrink-0 items-center">{action}</span>}
        </div>
        {children}
      </div>
    </li>
  )
}
