import { Kbd as UiKbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

const looks = {
  default: "rounded-md border bg-surface text-caption",
  key: "h-4.5 min-w-4.5 rounded-sm border border-input bg-card px-1 text-tiny font-normal text-muted-foreground phone:hidden",
  "on-ink":
    "h-4.5 min-w-4.5 rounded-sm border border-current/40 bg-transparent px-1 text-tiny font-normal text-current phone:hidden",
}

export function Kbd({
  children,
  look = "default",
  className,
}: {
  children: React.ReactNode
  look?: keyof typeof looks
  className?: string
}) {
  return <UiKbd className={cn(looks[look], className)}>{children}</UiKbd>
}
