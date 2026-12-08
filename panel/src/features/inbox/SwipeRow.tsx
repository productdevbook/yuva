import { Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon, CheckIcon, EllipsisIcon, RotateCcwIcon } from "lucide-react"
import { useRef, useState } from "react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSnoozeTimes } from "@/features/conversation/snooze"
import { useBulkUpdateConversations } from "@/features/inbox/queries"
import type { ConversationListItem } from "@/lib/api"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const REVEAL = 168
const TRIGGER = 56

function useRowChange(c: ConversationListItem) {
  const { t } = useLingui()
  const updater = useBulkUpdateConversations()
  const run = (to: { status: "closed" | "open" } | { status: "snoozed"; snooze_until: string }, text: string) => {
    const before =
      c.status === "snoozed" && c.snooze_until && Date.parse(c.snooze_until) > Date.now()
        ? { status: "snoozed" as const, snooze_until: c.snooze_until }
        : { status: c.status === "snoozed" ? ("open" as const) : c.status }
    updater
      .mutateAsync({ conversation_ids: [c.id], ...to })
      .then(() => toast(text, () => updater.mutate({ conversation_ids: [c.id], ...before })))
      .catch(() => toast(t`That did not work. Try again.`))
  }
  const closed = c.status === "closed"
  return {
    closed,
    done: () => run({ status: closed ? "open" : "closed" }, closed ? t`Reopened` : t`Closed`),
    snooze: (at: Date, when: string) =>
      run({ status: "snoozed", snooze_until: at.toISOString() }, t`Snoozed, back ${when}`),
  }
}

function Snoozes({ onPick }: { onPick: (at: Date, when: string) => void }) {
  const times = useSnoozeTimes()
  return times.map((o) => (
    <DropdownMenuItem key={o.label} onClick={() => onPick(o.at, o.when)}>
      {o.label}
      {o.detail && <DropdownMenuShortcut>{o.detail}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  ))
}

export function SwipeRow({ c, children }: { c: ConversationListItem; children: React.ReactNode }) {
  const { t } = useLingui()
  const change = useRowChange(c)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; from: number; moved: boolean } | null>(null)
  const sign = document.documentElement.dir === "rtl" ? 1 : -1
  const open = offset !== 0
  const settle = (to: number) => {
    setOffset(to)
    setDragging(false)
  }
  const reveal = Math.max(0, Math.min(REVEAL, offset * sign))
  return (
    <div role="none" className="relative overflow-hidden">
      <div
        aria-hidden={!open}
        inert={!open}
        className="absolute inset-y-0 end-0 flex text-sm font-medium"
        style={{ width: REVEAL }}
      >
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 bg-warn text-white"
              />
            }
          >
            <AlarmClockIcon aria-hidden className="size-5" />
            <Trans>Snooze</Trans>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <Snoozes onPick={(at, when) => (settle(0), change.snooze(at, when))} />
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-good text-white"
          onClick={() => (settle(0), change.done())}
        >
          {change.closed ? (
            <RotateCcwIcon aria-hidden className="size-5" />
          ) : (
            <CheckIcon aria-hidden className="size-5" />
          )}
          {change.closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
        </button>
      </div>
      <div
        className={cn("relative touch-pan-y bg-background", !dragging && "transition-transform duration-200")}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return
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
          setOffset(sign * Math.max(0, Math.min(REVEAL, s.from * sign + dx * sign)))
        }}
        onPointerUp={() => {
          const s = start.current
          start.current = null
          if (s?.moved) settle(reveal > TRIGGER ? sign * REVEAL : 0)
        }}
        onPointerCancel={() => {
          start.current = null
          settle(open ? sign * REVEAL : 0)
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
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={t`Row actions`}
                className="absolute end-1 top-1 z-10 grid size-9 place-items-center rounded-full bg-background text-muted-foreground pointer-events-none opacity-0 outline-none focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
              />
            }
          >
            <EllipsisIcon aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={change.done}>
              {change.closed ? <Trans>Reopen</Trans> : <Trans>Done</Trans>}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <Trans>Snooze until</Trans>
              </DropdownMenuLabel>
              <Snoozes onPick={change.snooze} />
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
