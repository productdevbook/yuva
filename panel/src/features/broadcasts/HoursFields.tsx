import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { END_OF_DAY, hoursInvalid, type HoursText } from "@/features/broadcasts/hours"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import {
  browserZone,
  clock,
  clockChange,
  dayLabel,
  localParts,
  wallClock,
  windowInstants,
  zoneCity,
  zoneLabel,
} from "@/lib/zones"

function HoursSummary({ zone, hours, days }: { zone: string; hours: HoursText; days: number }) {
  const { i18n } = useLingui()
  const [now] = useState(() => new Date())
  const city = zoneCity(zone)
  const inst = windowInstants(zone, localParts(zone, now).date, hours.start, hours.end)
  const start = wallClock(hours.start, i18n.locale)
  const end = wallClock(hours.end === END_OF_DAY ? "00:00" : hours.end, i18n.locale)
  const at = (d: Date | undefined, z: string) => (d ? clock(d, z, i18n.locale) : "")
  const utcStart = at(inst?.from, "UTC")
  const utcEnd = at(inst?.to, "UTC")
  const mine = browserZone()
  const mineStart = at(inst?.from, mine)
  const mineEnd = at(inst?.to, mine)
  const mineName = zoneLabel(mine, now, i18n.locale)
  const change = clockChange(zone, now, new Date(now.getTime() + days * 86_400_000))
  const date = change ? dayLabel(change, i18n.locale) : ""
  return (
    <div className="flex flex-col gap-1 text-sm text-muted-foreground">
      <p>
        <Trans>
          Mails go out between {start} and {end} {city} time ({utcStart}–{utcEnd} UTC) and continue the next day.
        </Trans>
      </p>
      {inst && mine !== zone && (mineStart !== start || mineEnd !== end) && (
        <p>
          <Trans>
            That is {mineStart}–{mineEnd} your time ({mineName}).
          </Trans>
        </p>
      )}
      {change && (
        <p>
          <Trans>
            Clocks change on {date}; the hours stay {start}–{end} local time.
          </Trans>
        </p>
      )}
    </div>
  )
}

export function HoursFields({
  zone,
  onZone,
  hours,
  onHours,
  disabled,
  inboxZone,
  days = 14,
}: {
  zone: string
  onZone: (zone: string) => void
  hours: HoursText
  onHours: (hours: HoursText) => void
  disabled?: boolean
  inboxZone?: string
  days?: number
}) {
  const bad = hoursInvalid(hours)
  const allDay = hours.end === END_OF_DAY
  return (
    <>
      <Field>
        <FieldLabel htmlFor="hours-zone">
          <Trans>Time zone</Trans>
        </FieldLabel>
        <ZoneInput id="hours-zone" value={zone} onChange={onZone} disabled={disabled} inboxZone={inboxZone} />
      </Field>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="hours-on">
            <Trans>Only send during set hours</Trans>
          </FieldLabel>
          <FieldDescription>
            <Trans>Outside them sending waits and goes on when they open again.</Trans>
          </FieldDescription>
        </FieldContent>
        <Switch
          id="hours-on"
          checked={hours.on}
          disabled={disabled}
          onCheckedChange={(on) => onHours({ ...hours, on })}
        />
      </Field>
      {hours.on && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field data-invalid={bad || undefined}>
              <FieldLabel htmlFor="hours-start">
                <Trans context="date range">From</Trans>
              </FieldLabel>
              <Input
                id="hours-start"
                type="time"
                step={900}
                dir="ltr"
                value={hours.start}
                disabled={disabled}
                aria-invalid={bad || undefined}
                onChange={(e) => onHours({ ...hours, start: e.target.value })}
              />
            </Field>
            <Field data-invalid={bad || undefined}>
              <FieldLabel htmlFor="hours-end">
                <Trans>Until</Trans>
              </FieldLabel>
              <Input
                key={String(allDay)}
                id="hours-end"
                type={allDay ? "text" : "time"}
                step={900}
                dir="ltr"
                value={hours.end}
                readOnly={allDay}
                disabled={disabled}
                aria-invalid={bad || undefined}
                onChange={(e) => onHours({ ...hours, end: e.target.value })}
              />
              <Button
                type="button"
                variant="link"
                size="sm"
                className="w-fit! px-0"
                disabled={disabled}
                onClick={() => onHours({ ...hours, end: allDay ? "23:45" : END_OF_DAY })}
              >
                {allDay ? <Trans>Pick a time</Trans> : <Trans>End of day (24:00)</Trans>}
              </Button>
            </Field>
          </div>
          {bad ? (
            <FieldError>
              <Trans>Pick at least 30 minutes</Trans>
            </FieldError>
          ) : (
            <HoursSummary zone={zone} hours={hours} days={days} />
          )}
        </>
      )}
    </>
  )
}
