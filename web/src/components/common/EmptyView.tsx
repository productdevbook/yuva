import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { cn } from "@/lib/utils"

export function EmptyView({
  title,
  text,
  action,
  icon,
  look = "default",
  className,
  testId,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
  icon?: React.ReactNode
  look?: "default" | "hero"
  className?: string
  testId?: string
}) {
  const hero = look === "hero"
  return (
    <Empty className={cn("gap-3 border-0 p-10 phone:p-6", hero && "gap-2.5 p-6", className)} data-testid={testId}>
      <EmptyHeader className={cn("gap-1", hero && "max-w-sm gap-2.5")}>
        {icon}
        <EmptyTitle
          className={cn("text-body font-medium tracking-normal", hero && "text-heading font-semibold")}
          role={hero ? "heading" : undefined}
          aria-level={hero ? 2 : undefined}
        >
          {title}
        </EmptyTitle>
        {text && (
          <EmptyDescription
            className={cn(
              "text-small text-muted-foreground",
              hero && "text-body leading-relaxed text-muted-foreground"
            )}
          >
            {text}
          </EmptyDescription>
        )}
      </EmptyHeader>
      {action && (
        <EmptyContent className={cn(hero && "mt-2 flex-row flex-wrap justify-center gap-2")}>{action}</EmptyContent>
      )}
    </Empty>
  )
}

export function EmptyRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("m-0 flex min-h-10 items-center py-2.5 text-small text-muted-foreground", className)}>
      {children}
    </p>
  )
}
