import { Plural, useLingui } from "@lingui/react/macro"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function Delta({
  now,
  before,
  points,
  goodDown,
  title,
}: {
  now: number | undefined
  before: number | undefined
  points?: boolean
  goodDown?: boolean
  title?: string
}) {
  const { i18n } = useLingui()
  if (now === undefined || before === undefined) return null
  const value = points ? Math.round((now - before) * 100) : before > 0 ? now / before - 1 : undefined
  if (value === undefined || Math.round(value * 100) === 0) return null
  const good = goodDown ? value < 0 : value > 0
  const Icon = value > 0 ? TrendingUpIcon : TrendingDownIcon
  const shown = points ? (
    <Plural value={Math.abs(value)} one="# point" other="# points" />
  ) : (
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(Math.abs(value))
  )
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap tabular-nums",
        good ? "text-good" : "text-late"
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{value > 0 ? "+" : "−"}</span>
      {shown}
    </span>
  )
}
