import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { useUpdateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { MAX_DAYS, type SendAt } from "@/features/broadcasts/sendAt"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import type { Broadcast } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"
import {
  addDays,
  clock,
  dayLabel,
  localParts,
  nextWindowOpening,
  wallClock,
  zoneCity,
  zoneLabel,
  zoneOffset,
} from "@/lib/zones"

function Exactly({ b, at, mine }: { b: Broadcast; at: Date; mine: string }) {
  const { i18n } = useLingui()
  const zone = b.timezone
  const sendDate = dayLabel(localParts(zone, at).date, i18n.locale)
  const sendTime = clock(at, zone, i18n.locale)
  const city = zoneCity(zone)
  const offset = zoneOffset(zone, at, i18n.locale)
  const utcTime = clock(at, "UTC", i18n.locale)
  const mineTime = clock(at, mine, i18n.locale)
  const mineName = zoneLabel(mine, at, i18n.locale)
  const closed = b.send_window && nextWindowOpening(zone, at, b.send_window.start, b.send_window.end)
  const openTime = closed ? wallClock(closed.time, i18n.locale) : ""
  const openDate = closed ? dayLabel(closed.date, i18n.locale) : ""
  return (
    <>
      <div className="flex flex-col gap-0.5 text-sm" aria-live="polite">
        <p>
          <Trans>
            Sends on {sendDate} at {sendTime} {city} time ({offset})
          </Trans>
        </p>
        <p className="text-muted-foreground">
          <Trans>= {utcTime} UTC</Trans>
        </p>
        {mine !== zone && zoneOffset(mine, at, "en") !== zoneOffset(zone, at, "en") && (
          <p className="text-muted-foreground">
            <Trans>
              = {mineTime} your time ({mineName})
            </Trans>
          </p>
        )}
      </div>
      {closed && (
        <Alert>
          <TriangleAlertIcon className="text-warn" />
          <AlertDescription>
            <Trans>
              The sending hours are closed then; sending starts at {openTime} on {openDate}.
            </Trans>
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}

export function SendWhen({
  b,
  send,
  update,
  bare,
}: {
  b: Broadcast
  send: SendAt
  update: ReturnType<typeof useUpdateBroadcast>
  bare?: boolean
}) {
  const { t } = useLingui()
  const inboxZone = useInboxes().data?.find((i) => i.id === b.inbox_id)?.timezone
  const today = localParts(b.timezone, new Date(send.now)).date
  const bad = !send.valid || undefined
  return (
    <FieldGroup>
      {!bare && (
        <Choices
          label={t`When`}
          value={send.mode}
          options={[
            ["now", b.kind === "triggered" ? t`Start now` : t`Send now`],
            ["later", t`Schedule`],
          ]}
          onChange={send.setMode}
        />
      )}
      {send.mode === "later" && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field data-invalid={bad}>
              <FieldLabel htmlFor="send-date">
                <Trans>Send on</Trans>
              </FieldLabel>
              <Input
                id="send-date"
                type="date"
                value={send.date}
                min={today}
                max={addDays(today, MAX_DAYS)}
                aria-invalid={bad}
                onChange={(e) => send.setDate(e.target.value)}
              />
            </Field>
            <Field data-invalid={bad}>
              <FieldLabel htmlFor="send-time">
                <Trans>At</Trans>
              </FieldLabel>
              <Input
                id="send-time"
                type="time"
                value={send.time}
                aria-invalid={bad}
                onChange={(e) => send.setTime(e.target.value)}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="send-zone">
              <Trans>Time zone</Trans>
            </FieldLabel>
            <ZoneInput
              id="send-zone"
              value={b.timezone}
              inboxZone={inboxZone}
              disabled={update.isPending}
              onChange={(timezone) => update.mutate({ timezone })}
            />
          </Field>
          {send.at ? (
            <Exactly b={b} at={send.at} mine={send.mine} />
          ) : (
            <FieldError>
              <Trans>Pick a time in the next 90 days.</Trans>
            </FieldError>
          )}
        </>
      )}
    </FieldGroup>
  )
}
