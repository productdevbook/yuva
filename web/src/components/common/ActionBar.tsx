import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const actionBar = cva(
  "sticky bottom-0 z-2 flex min-h-14.5 shrink-0 items-center gap-1.5 overflow-x-auto border-t px-4 py-3 [scrollbar-width:none]",
  {
    variants: {
      tone: {
        default: "border-line bg-card",
        ok: "border-transparent bg-ok-wash text-ok",
        info: "border-transparent bg-info-wash text-info",
        violet: "border-transparent bg-violet-wash text-violet",
        quiet: "border-transparent bg-raise text-fg2",
        bad: "border-transparent bg-bad-wash text-bad",
      },
    },
    defaultVariants: { tone: "default" },
  }
)

export function ActionBar({
  tone,
  label,
  role = "toolbar",
  className,
  testId,
  children,
}: VariantProps<typeof actionBar> & {
  label?: string
  role?: "toolbar" | "status"
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <div role={role} aria-label={label} className={cn(actionBar({ tone }), className)} data-testid={testId}>
      {children}
    </div>
  )
}
