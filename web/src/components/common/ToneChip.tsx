import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const toneChip = cva(
  "inline-flex h-4.5 max-w-full min-w-0 shrink-0 items-center rounded-sm px-1.5 text-caption font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        ok: "bg-ok-wash text-ok",
        warn: "bg-warn-wash text-warn",
        bad: "bg-bad-wash text-bad",
        info: "bg-info-wash text-info",
        violet: "bg-violet-wash text-violet",
        gold: "bg-gold-wash text-gold",
        brand: "bg-brand-wash text-brand",
        quiet: "bg-raise text-quiet",
        raise: "bg-raise text-fg2",
        note: "bg-note text-note-ink",
      },
      mono: { true: "font-mono" },
    },
    defaultVariants: { tone: "raise" },
  }
)

export type Tone = NonNullable<VariantProps<typeof toneChip>["tone"]>

export function ToneChip({
  tone,
  mono,
  className,
  children,
  testId,
  state,
  ...rest
}: VariantProps<typeof toneChip> &
  Omit<React.ComponentProps<"span">, "children"> & {
    children: React.ReactNode
    testId?: string
    state?: string
  }) {
  return (
    <span className={cn(toneChip({ tone, mono }), className)} data-testid={testId} data-state={state} {...rest}>
      <span className="truncate">{children}</span>
    </span>
  )
}

type PillTone = "success" | "warning" | "danger" | "info" | "muted" | "brand"

const pillTone: Record<PillTone, Tone> = {
  success: "ok",
  warning: "warn",
  danger: "bad",
  info: "info",
  muted: "quiet",
  brand: "brand",
}

export function Pill({
  tone = "success",
  children,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & { tone?: PillTone; children: React.ReactNode }) {
  return (
    <ToneChip tone={pillTone[tone]} {...props}>
      {children}
    </ToneChip>
  )
}
