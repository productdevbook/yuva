import { Trans } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { useDayLabel } from "@/components/common/FlatList"
import { useMessageScrollerScrollable, useMessageScrollerVisibility } from "@/components/ui/message-scroller"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

const line = "m-0 pt-6 pb-1 text-caption text-muted-foreground"

export const DAY_ID = "day:"

export function DayMarker({ iso }: { iso: string }) {
  const dayLabel = useDayLabel()
  return (
    <p className={line} data-testid="day-separator">
      {dayLabel(iso)}
    </p>
  )
}

export function ImportedMarker() {
  return (
    <p className={line} data-testid="imported-separator">
      <Trans>Imported history above · new in Yuva below</Trans>
    </p>
  )
}

function useScrolling(root: React.RefObject<HTMLDivElement | null>) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = root.current
    if (!el) return
    let input = 0
    let showing = false
    let timer = 0
    const mark = () => {
      input = Date.now()
    }
    const scroll = () => {
      if (!showing && Date.now() - input > 1000) return
      showing = true
      setOn(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        showing = false
        setOn(false)
      }, 1200)
    }
    const inputs = ["wheel", "touchmove", "pointerdown", "keydown"] as const
    for (const name of inputs) el.addEventListener(name, mark, { passive: true })
    el.addEventListener("scroll", scroll, { passive: true })
    return () => {
      for (const name of inputs) el.removeEventListener(name, mark)
      el.removeEventListener("scroll", scroll)
      window.clearTimeout(timer)
    }
  }, [root])
  return on
}

export function DayChip({ items, root }: { items: Message[]; root: React.RefObject<HTMLDivElement | null> }) {
  const dayLabel = useDayLabel()
  const { visibleMessageIds } = useMessageScrollerVisibility()
  const { start } = useMessageScrollerScrollable()
  const scrolling = useScrolling(root)
  const first = visibleMessageIds[0]
  const m = first && !first.startsWith(DAY_ID) ? items.find((x) => x.id === first) : undefined
  if (!m) return null
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center transition-opacity duration-300",
        start && scrolling ? "opacity-100" : "opacity-0"
      )}
      aria-hidden
      data-testid="day-chip"
      data-active={start && scrolling}
    >
      <span className="rounded-full border bg-popover px-3 py-1 text-caption text-muted-foreground">
        {dayLabel(m.created_at)}
      </span>
    </div>
  )
}
