import { Trans } from "@lingui/react/macro"
import { AlarmClockIcon, CheckCheckIcon, CheckIcon, InboxIcon } from "lucide-react"
import { useRef, useState } from "react"

import type { FeedChange } from "@/features/notifications/feedState"
import { FeedSnoozeMenu } from "@/features/notifications/FeedSnooze"
import type { FeedItem } from "@/features/notifications/queries"
import { cn } from "@/lib/utils"

const BUTTON = 72
const TRIGGER = 56
const action = "flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-white"

export function FeedSwipe({
  items,
  change,
  onMark,
  className,
  children,
}: {
  items: FeedItem[]
  change: FeedChange
  onMark: (items: FeedItem[]) => void
  className?: string
  children: React.ReactNode
}) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; from: number; moved: boolean } | null>(null)
  const unread = items.some((i) => !i.read)
  const done = items.every((i) => i.state === "done")
  const width = BUTTON * (unread ? 3 : 2)
  const sign = document.documentElement.dir === "rtl" ? 1 : -1
  const open = offset !== 0
  const settle = (to: number) => {
    setOffset(to)
    setDragging(false)
  }
  const reveal = Math.max(0, Math.min(width, offset * sign))
  const after = (run: () => unknown) => () => {
    settle(0)
    run()
  }
  return (
    <div role="none" className="relative overflow-hidden">
      <div aria-hidden={!open} inert={!open} className="absolute inset-y-0 end-0 flex md:hidden" style={{ width }}>
        {unread && (
          <button type="button" className={cn(action, "bg-muted-foreground")} onClick={after(() => onMark(items))}>
            <CheckCheckIcon aria-hidden className="size-5" />
            <Trans>Read</Trans>
          </button>
        )}
        <FeedSnoozeMenu
          items={items}
          change={change}
          button={
            <button type="button" className={cn(action, "bg-foreground/70")}>
              <AlarmClockIcon aria-hidden className="size-5" />
              <Trans>Snooze</Trans>
            </button>
          }
        />
        <button
          type="button"
          className={cn(action, "bg-good")}
          onClick={after(() => void (done ? change.toInbox(items) : change.done(items)))}
        >
          {done ? <InboxIcon aria-hidden className="size-5" /> : <CheckIcon aria-hidden className="size-5" />}
          {done ? <Trans>Inbox</Trans> : <Trans>Done</Trans>}
        </button>
      </div>
      <div
        className={cn(
          "relative touch-pan-y bg-background",
          !dragging && "transition-transform duration-200",
          className
        )}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" || matchMedia("(min-width: 768px)").matches) return
          start.current = { x: e.clientX, y: e.clientY, from: offset, moved: false }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s) return
          const dx = e.clientX - s.x
          if (!s.moved) {
            if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return
            s.moved = true
            setDragging(true)
          }
          setOffset(sign * Math.max(0, Math.min(width, s.from * sign + dx * sign)))
        }}
        onPointerUp={() => {
          const s = start.current
          start.current = null
          if (s?.moved) settle(reveal > TRIGGER ? sign * width : 0)
        }}
        onPointerCancel={() => {
          start.current = null
          settle(open ? sign * width : 0)
        }}
        onClickCapture={(e) => {
          if (open) {
            e.preventDefault()
            e.stopPropagation()
            settle(0)
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
