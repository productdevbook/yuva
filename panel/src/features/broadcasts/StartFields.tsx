import { Plural, Trans } from "@lingui/react/macro"

import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { BroadcastTriggerEvent } from "@/lib/api"

export function StartFields({
  event,
  days,
  valid,
  synced,
  count,
  onDays,
  service,
}: {
  event: BroadcastTriggerEvent
  days: string
  valid: boolean
  synced: boolean
  count: number
  onDays: (days: string) => void
  service: { inboxName: string; checked: boolean; onChange: (on: boolean) => void } | null
}) {
  const subscribed = event === "subscribed"
  const inboxName = service?.inboxName
  return (
    <FieldGroup>
      {event === "attribute_changed" ? (
        <p className="text-sm text-muted-foreground">
          <Trans>Only people who start to match from now on get it. Nobody who already matches is included.</Trans>
        </p>
      ) : (
        <Field data-invalid={!valid || undefined}>
          <FieldLabel htmlFor="start-days">
            {subscribed ? (
              <Trans>Also send to people who confirmed a subscription during the last</Trans>
            ) : (
              <Trans>Also send to people who first signed in during the last</Trans>
            )}
          </FieldLabel>
          <div className="flex items-center gap-2 text-sm">
            <Input
              id="start-days"
              inputMode="numeric"
              className="w-16"
              value={days}
              maxLength={2}
              aria-invalid={!valid || undefined}
              onChange={(e) => onDays(e.target.value.trim())}
            />
            <Trans>days (0 to 30)</Trans>
          </div>
          {valid ? (
            <FieldDescription aria-live="polite">
              {!synced ? (
                <Trans>Counting…</Trans>
              ) : count === 0 ? (
                subscribed ? (
                  <Trans>Only people who confirm from now on get it.</Trans>
                ) : (
                  <Trans>Only people who sign in from now on get it.</Trans>
                )
              ) : subscribed ? (
                <Trans>
                  <Plural value={count} one="# person" other="# people" /> who confirmed before would get it too, before
                  anyone who bounced, left or does not match is left out.
                </Trans>
              ) : (
                <Trans>
                  <Plural value={count} one="# person" other="# people" /> who signed in before would get it too, before
                  anyone who bounced, left or does not match is left out.
                </Trans>
              )}
            </FieldDescription>
          ) : (
            <FieldError>
              <Trans>Use a whole number from 0 to 30.</Trans>
            </FieldError>
          )}
        </Field>
      )}
      {service && (
        <Field orientation="horizontal">
          <Checkbox id="start-service" checked={service.checked} onCheckedChange={service.onChange} />
          <FieldContent>
            <FieldLabel htmlFor="start-service">
              <Trans>This mail is about using {inboxName}, not advertising.</Trans>
            </FieldLabel>
            <FieldDescription>
              <Trans>Who confirmed it and when is saved in the audit log.</Trans>
            </FieldDescription>
          </FieldContent>
        </Field>
      )}
    </FieldGroup>
  )
}
