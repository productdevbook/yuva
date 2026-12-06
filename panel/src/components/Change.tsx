import { useLingui } from "@lingui/react/macro"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function Change({ value, goodDown, title }: { value: number; goodDown?: boolean; title?: string }) {
  const { i18n } = useLingui()
  if (!value) return null
  const good = goodDown ? value < 0 : value > 0
  const Icon = value > 0 ? TrendingUpIcon : TrendingDownIcon
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  return (
    <span
      aria-label={title ? `${percent.format(value)}, ${title}` : percent.format(value)}
      title={title}
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
        good ? "text-good" : "text-late"
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {percent.format(Math.abs(value))}
    </span>
  )
}
