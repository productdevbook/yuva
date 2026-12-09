import { Trans, useLingui } from "@lingui/react/macro"
import { BellOffIcon, CheckIcon } from "lucide-react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import {
  endOfToday,
  hoursFromNow,
  pausedUntil,
  tomorrowMorning,
  useClockTime,
  usePauseNotifications,
  useSetAvailability,
  type AvailabilityChange,
} from "@/lib/availability"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <DropdownMenuItem
      role="menuitemradio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "h-7 rounded-full border px-2.5 py-0 text-xs",
        on && "border-primary bg-primary/10 text-primary focus:bg-primary/15 focus:text-primary"
      )}
    >
      {children}
    </DropdownMenuItem>
  )
}

export function StatusItems() {
  const { t } = useLingui()
  const { person } = useSession().me
  const setAvailability = useSetAvailability()
  const pause = usePauseNotifications()
  const clock = useClockTime()
  const away = person.availability === "away"
  const until = away ? person.availability_until : undefined
  const paused = pausedUntil(person)
  const awayTime = until ? clock(until) : ""
  const pauseTime = paused ? clock(paused) : ""
  const pick = (v: AvailabilityChange) =>
    setAvailability.mutate(v, { onError: () => toast(t`The status was not changed. Try again.`) })
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Your status</Trans>
        </DropdownMenuLabel>
        <DropdownMenuItem aria-checked={!away} role="menuitemradio" onClick={() => pick("auto")}>
          <span aria-hidden className="mx-1 size-2 rounded-full bg-good" />
          <Trans>Online</Trans>
          {!away && <CheckIcon className="ms-auto text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem aria-checked={away} role="menuitemradio" onClick={() => pick("away")} className="items-start">
          <span aria-hidden className="mx-1 mt-1.5 size-2 rounded-full border border-muted-foreground" />
          <span className="flex flex-col">
            <Trans>Away</Trans>
            <span className="text-xs text-muted-foreground">
              {until ? (
                <Trans>Until {awayTime}; no new conversations are assigned to you meanwhile</Trans>
              ) : (
                <Trans>No new conversations are assigned to you; you are notified only about your own</Trans>
              )}
            </span>
          </span>
          {away && <CheckIcon className="ms-auto text-primary" />}
        </DropdownMenuItem>
        <div className="flex flex-col gap-1.5 px-2 pt-0.5 pb-1.5 ps-7">
          <span className="text-xs text-muted-foreground">
            <Trans>How long?</Trans>
          </span>
          <div role="group" aria-label={t`How long?`} className="flex flex-wrap gap-1">
            <Chip on={false} onClick={() => pick({ availability: "away", until: hoursFromNow(1).toISOString() })}>
              <Trans>1 hour</Trans>
            </Chip>
            <Chip on={false} onClick={() => pick({ availability: "away", until: endOfToday().toISOString() })}>
              <Trans>Today</Trans>
            </Chip>
            <Chip on={away && !until} onClick={() => pick({ availability: "away", until: null })}>
              <Trans>Until I change it</Trans>
            </Chip>
          </div>
        </div>
      </DropdownMenuGroup>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="items-start">
          <BellOffIcon className="mt-0.5" />
          <span className="flex min-w-0 flex-col">
            <Trans>Pause notifications</Trans>
            <span className="text-xs text-muted-foreground">
              {paused ? <Trans>Paused until {pauseTime}</Trans> : <Trans>No sound or instant notification</Trans>}
            </span>
          </span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-52">
          <DropdownMenuItem onClick={() => pause.mutate(hoursFromNow(1))}>
            <Trans>For 1 hour</Trans>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => pause.mutate(hoursFromNow(3))}>
            <Trans>For 3 hours</Trans>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => pause.mutate(endOfToday())}>
            <Trans>Until the end of today</Trans>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => pause.mutate(tomorrowMorning())}>
            <Trans>Until tomorrow morning</Trans>
          </DropdownMenuItem>
          {paused && (
            <DropdownMenuItem onClick={() => pause.mutate(null)}>
              <Trans>Turn notifications back on</Trans>
            </DropdownMenuItem>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}
