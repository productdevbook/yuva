import { useLingui } from "@lingui/react/macro"

import type { Availability, Me } from "@/lib/api"
import { useUpdateMe } from "@/lib/me"
import { toast } from "@/lib/toast"

export type AvailabilityChange = Availability | { availability: "away"; until: string | null }

export function useSetAvailability() {
  const { t } = useLingui()
  const update = useUpdateMe()
  const clock = useClockTime()
  return {
    isPending: update.isPending,
    mutate: (value: AvailabilityChange, options?: { onError?: () => void }) =>
      update.mutate(
        typeof value === "string" ? { availability: value } : { availability: "away", availability_until: value.until },
        {
          onSuccess: (data) => {
            const { availability, availability_until: until } = data.person
            const time = until ? clock(until) : ""
            toast(
              availability !== "away" ? t`You are available` : until ? t`You are away until ${time}` : t`You are away`
            )
          },
          onError: options?.onError,
        }
      ),
  }
}

const HOUR = 3_600_000

export function pausedUntil(person: Me["person"], now = Date.now()) {
  const until = person.notifications_paused_until
  return until && Date.parse(until) > now ? until : undefined
}

export function endOfToday(now = new Date()) {
  const end = new Date(now)
  end.setHours(23, 59, 0, 0)
  return end
}

export function tomorrowMorning(now = new Date()) {
  const next = new Date(now)
  next.setDate(next.getDate() + 1)
  next.setHours(8, 0, 0, 0)
  return next
}

export function hoursFromNow(hours: number, now = Date.now()) {
  return new Date(now + hours * HOUR)
}

export function useClockTime() {
  const { i18n } = useLingui()
  return (iso: string) => {
    const at = new Date(iso)
    const today = new Date().toDateString() === at.toDateString()
    return new Intl.DateTimeFormat(
      i18n.locale,
      today ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" }
    ).format(at)
  }
}

export function usePauseNotifications() {
  const { t } = useLingui()
  const update = useUpdateMe()
  const clock = useClockTime()
  return {
    isPending: update.isPending,
    mutate: (until: Date | null) =>
      update.mutate(
        { notifications_paused_until: until ? until.toISOString() : null },
        {
          onSuccess: (data) => {
            const paused = pausedUntil(data.person)
            toast(paused ? t`Notifications paused until ${clock(paused)}` : t`Notifications are on again`)
          },
          onError: () => toast(t`Notifications were not changed. Try again.`),
        }
      ),
  }
}
