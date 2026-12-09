import { Trans, useLingui } from "@lingui/react/macro"
import { CalendarIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { FeedChange } from "@/features/notifications/feedState"
import type { FeedItem } from "@/features/notifications/queries"
import { formatWhen } from "@/lib/format"
import { lazy } from "@/lib/lazy"

const PickTimeDialog = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.PickTimeDialog })))

function at9(base: Date, addDays: number) {
  const d = new Date(base)
  d.setDate(d.getDate() + addDays)
  d.setHours(9, 0, 0, 0)
  return d
}

function useTimes() {
  const { t, i18n } = useLingui()
  const [now] = useState(() => new Date())
  const time = (d: Date, weekday?: "short") =>
    new Intl.DateTimeFormat(i18n.locale, { weekday, hour: "2-digit", minute: "2-digit" }).format(d)
  const hour = new Date(now.getTime() + 3_600_000)
  const tomorrow = at9(now, 1)
  const monday = at9(now, (8 - now.getDay()) % 7 || 7)
  return [
    { at: hour, label: t`In 1 hour`, detail: time(hour) },
    { at: tomorrow, label: t`Tomorrow morning`, detail: time(tomorrow, "short") },
    ...(monday.getTime() === tomorrow.getTime()
      ? []
      : [{ at: monday, label: t`Next week`, detail: time(monday, "short") }]),
  ]
}

export function FeedSnoozeItems({
  items,
  change,
  onCustom,
}: {
  items: FeedItem[]
  change: FeedChange
  onCustom: () => void
}) {
  const { i18n } = useLingui()
  const times = useTimes()
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Snooze the notification</Trans>
        </DropdownMenuLabel>
        {times.map((o) => (
          <DropdownMenuItem
            key={o.label}
            onClick={() => void change.snooze(items, o.at, formatWhen(o.at, i18n.locale))}
          >
            {o.label}
            <DropdownMenuShortcut>{o.detail}</DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}
        {items.every((i) => i.conversation) && (
          <DropdownMenuItem onClick={() => void change.untilReply(items)}>
            <Trans>When the contact writes again</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={onCustom}>
        <CalendarIcon />
        <Trans>Pick a date and time…</Trans>
      </DropdownMenuItem>
    </>
  )
}

export function FeedSnoozeMenu({
  items,
  change,
  button,
  open,
  onOpenChange,
  align = "end",
}: {
  items: FeedItem[]
  change: FeedChange
  button: React.ReactElement<React.ComponentProps<"button">>
  open?: boolean
  onOpenChange?: (open: boolean) => void
  align?: "start" | "end"
}) {
  const { i18n } = useLingui()
  const [custom, setCustom] = useState<FeedItem[] | null>(null)
  return (
    <>
      <MenuButton open={open} onOpenChange={onOpenChange} align={align} className="w-64" button={button}>
        <FeedSnoozeItems items={items} change={change} onCustom={() => setCustom(items)} />
      </MenuButton>
      {custom && (
        <Suspense fallback={null}>
          <PickTimeDialog
            title={<Trans>Snooze the notification</Trans>}
            confirm={<Trans>Snooze</Trans>}
            onPick={(at) => void change.snooze(custom, at, formatWhen(at, i18n.locale))}
            onClose={() => setCustom(null)}
          />
        </Suspense>
      )}
    </>
  )
}
