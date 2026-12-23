import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"

import { FINISHED } from "@/features/broadcasts/broadcastQueries"
import type { Broadcast } from "@/lib/api"
import { cn } from "@/lib/utils"

export function Points({ value, goodDown }: { value: number; goodDown?: boolean }) {
  const { i18n } = useLingui()
  if (!value) return null
  const good = goodDown ? value < 0 : value > 0
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon
  const points = new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format(Math.abs(value) * 100)
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-good" : "text-late")}>
      <Icon aria-hidden className="size-3" />
      <Trans>{points} pt</Trans>
    </span>
  )
}

export function sentOnes(items: Broadcast[]) {
  return items
    .filter((b) => FINISHED.includes(b.state) && b.counts.sent > 0)
    .toSorted((a, b) => (b.finished_at ?? b.updated_at).localeCompare(a.finished_at ?? a.updated_at))
}
