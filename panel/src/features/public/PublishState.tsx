import { Trans } from "@lingui/react/macro"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export function StateDot({ tone }: { tone: "good" | "warn" | "late" | "info" | "muted" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        { good: "bg-good", warn: "bg-warn", late: "bg-late", info: "bg-chart-2", muted: "bg-muted-foreground/60" }[tone]
      )}
    />
  )
}

export function StateBadge({
  tone,
  children,
}: {
  tone: "good" | "warn" | "late" | "info" | "muted"
  children: React.ReactNode
}) {
  return (
    <Badge variant="outline" className="gap-1.5 rounded-full">
      <StateDot tone={tone} />
      {children}
    </Badge>
  )
}

export function PublishState({ published, changed }: { published: boolean; changed?: boolean }) {
  return (
    <StateBadge tone={published ? (changed ? "warn" : "good") : "warn"}>
      {published ? (
        changed ? (
          <Trans>Published, changed</Trans>
        ) : (
          <Trans>Published</Trans>
        )
      ) : (
        <Trans>Not published</Trans>
      )}
    </StateBadge>
  )
}
