import { cn } from "@/lib/utils"

export type PillTone = "good" | "warn" | "bad" | "info" | "brand" | "neutral"

const TONES: Record<PillTone, string> = {
  good: "bg-good-tint text-good-ink",
  warn: "bg-warn-tint text-warn",
  bad: "bg-bad-tint text-bad",
  info: "bg-link-tint text-link",
  brand: "bg-brand-tint text-brand-ink",
  neutral: "bg-muted text-ink-quiet",
}

export function Pill({
  tone = "neutral",
  className,
  children,
}: {
  tone?: PillTone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] w-fit shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap [&>svg]:size-3",
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}
