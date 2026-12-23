import { cn } from "@/lib/utils"

export type PillTone = "good" | "warn" | "bad" | "info" | "brand" | "neutral"

const TONES: Record<PillTone, string> = {
  good: "y-ok",
  warn: "y-wa",
  bad: "y-ba",
  info: "y-in",
  brand: "y-br",
  neutral: "",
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
  return <span className={cn("y-bd w-fit shrink-0 [&>svg]:size-3", TONES[tone], className)}>{children}</span>
}
