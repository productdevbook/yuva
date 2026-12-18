import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Card, SaveCard } from "@/components/SettingsCard"
import { CheckLine } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useNow } from "@/hooks/use-now"
import { formatDateTime } from "@/lib/format"
import { useUpdateMe, type QuietHours } from "@/lib/me"
import { useSession } from "@/lib/session"
import { wallClock, zoneLabel } from "@/lib/zones"

const WEEK = [1, 2, 3, 4, 5, 6, 0]
const DEFAULT: QuietHours = { days: [0, 1, 2, 3, 4, 5, 6], start: "22:00", end: "08:00" }

function dayName(day: number, locale: string) {
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(2023, 0, day + 1))
  )
}

export function QuietHoursCard() {
  const { t, i18n } = useLingui()
  const { me } = useSession()
  const saved = me.person.quiet_hours
  const zone = me.person.time_zone
  const [on, setOn] = useState(!!saved)
  const [q, setQ] = useState<QuietHours>(saved ?? DEFAULT)
  const [at] = useState(() => new Date())
  const save = useUpdateMe()
  const days = [...q.days].sort()
  const changed = on !== !!saved || (on && JSON.stringify({ ...q, days }) !== JSON.stringify(saved))
  const valid = !on || (q.days.length > 0 && !!q.start && !!q.end && q.start !== q.end)
  const start = wallClock(q.start, i18n.locale)
  const end = wallClock(q.end, i18n.locale)
  const zoneName = zone ? zoneLabel(zone, at, i18n.locale) : ""
  return (
    <SaveCard
      title={<Trans>Quiet hours</Trans>}
      text={<Trans>Your phone and computer stay silent in these hours; what you missed waits in the panel.</Trans>}
      note={
        on && valid ? (
          <Trans>
            No push notifications from {start} to {end}; e-mails wait until the quiet hours end.
          </Trans>
        ) : (
          <Trans>Applies in every workspace.</Trans>
        )
      }
      changed={changed}
      ready={valid}
      saving={save.isPending}
      error={save.error}
      onCancel={() => {
        setOn(!!saved)
        setQ(saved ?? DEFAULT)
      }}
      onSave={() => save.mutate({ quiet_hours: on ? { ...q, days } : null })}
    >
      <CheckLine id="quiet-on" title={<Trans>Keep quiet hours</Trans>} checked={on} onChange={setOn} />
      {on && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="quiet-start" className="font-medium">
              <Trans>Hours</Trans>
            </label>
            <Input
              id="quiet-start"
              type="time"
              className="w-28"
              value={q.start}
              onChange={(e) => setQ({ ...q, start: e.target.value })}
            />
            <span className="text-muted-foreground">–</span>
            <Input
              aria-label={t`Until`}
              type="time"
              className="w-28"
              value={q.end}
              onChange={(e) => setQ({ ...q, end: e.target.value })}
            />
          </div>
          <p className="text-[13px] text-muted-foreground">
            {zone ? (
              <Trans>Past midnight, they end the next morning; times are in {zoneName}.</Trans>
            ) : (
              <Trans>
                Set your <Link to="/settings/profile">time zone</Link> first; until then the hours are read in UTC.
              </Trans>
            )}
          </p>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">
              <Trans>Days</Trans>
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {WEEK.map((d) => (
                <label key={d} className="flex min-h-10 items-center gap-2 text-sm sm:min-h-0">
                  <Checkbox
                    checked={q.days.includes(d)}
                    onCheckedChange={(c) =>
                      setQ({ ...q, days: c === true ? [...q.days, d] : q.days.filter((x) => x !== d) })
                    }
                  />
                  {dayName(d, i18n.locale)}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </SaveCard>
  )
}

const HOUR = 3_600_000

export function PauseCard() {
  const { t, i18n } = useLingui()
  const { me } = useSession()
  const now = useNow(60_000)
  const save = useUpdateMe()
  const until = me.person.notifications_paused_until
  const paused = !!until && Date.parse(until) > now
  const pause = (ms: number) => save.mutate({ notifications_paused_until: new Date(now + ms).toISOString() })
  const when = until ? formatDateTime(until, i18n.locale) : ""
  return (
    <Card
      title={<Trans>Pause notifications</Trans>}
      text={
        paused ? (
          <Trans>Paused until {when}. Your feed still fills; nothing is pushed or e-mailed until then.</Trans>
        ) : (
          <Trans>Stop push and notification e-mails for a while, in every workspace. Your feed still fills.</Trans>
        )
      }
    >
      <div className="flex flex-wrap gap-2">
        {paused ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-10"
            disabled={save.isPending}
            onClick={() => save.mutate({ notifications_paused_until: null })}
          >
            <Trans>Resume now</Trans>
          </Button>
        ) : (
          (
            [
              [HOUR, t`For 1 hour`],
              [8 * HOUR, t`For 8 hours`],
              [24 * HOUR, t`For 1 day`],
              [7 * 24 * HOUR - 60_000, t`For 7 days`],
            ] as const
          ).map(([ms, label]) => (
            <Button
              key={ms}
              variant="outline"
              size="sm"
              className="max-sm:h-10"
              disabled={save.isPending}
              onClick={() => pause(ms)}
            >
              {label}
            </Button>
          ))
        )}
      </div>
      <ErrorAlert error={save.error} />
    </Card>
  )
}
