import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { RadioCards } from "@/components/RadioCards"
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ConditionRow } from "@/features/broadcasts/ConditionRow"
import { useLists } from "@/features/broadcasts/listQueries"
import {
  delayMinutes,
  useEventNames,
  type DelayText,
  type DelayUnit,
  type TriggerDraft,
} from "@/features/broadcasts/trigger"
import type { BroadcastBasis, BroadcastTriggerEvent } from "@/lib/api"

function TriggerList({
  inboxId,
  value,
  disabled,
  onChange,
}: {
  inboxId: string
  value?: string
  disabled?: boolean
  onChange: (id: string) => void
}) {
  const { t } = useLingui()
  const open = useLists(inboxId, false)
  const archived = useLists(inboxId, true)
  const items = open.data?.pages.flatMap((p) => p.items) ?? []
  const old = archived.data?.pages.flatMap((p) => p.items).find((l) => l.id === value && l.archived_at)
  const known = !value || !!old || items.some((l) => l.id === value)
  const gone = !known && !open.isPending && !archived.isPending
  const options = [...items, ...(old && !items.some((l) => l.id === old.id) ? [old] : [])]
  return (
    <Field data-invalid={gone || undefined}>
      <FieldLabel htmlFor="trigger-list">
        <Trans>List</Trans>
      </FieldLabel>
      <PickSelect
        id="trigger-list"
        value={known ? (value ?? "") : ""}
        disabled={disabled}
        placeholder={open.data && items.length === 0 ? t`This inbox has no mailing list yet.` : t`Pick a list`}
        options={options.map((l) => [l.id, l.name])}
        onChange={onChange}
      />
      {gone ? (
        <FieldError>
          <Trans>This list was deleted. Pick another list, or stop this triggered e-mail.</Trans>
        </FieldError>
      ) : (
        <FieldDescription>
          <Trans>
            Counts when a subscription becomes confirmed, not when it is still waiting for the person to confirm. People
            an import added never start it.
          </Trans>
        </FieldDescription>
      )}
    </Field>
  )
}

export function TriggerEvent({
  trigger,
  inboxId,
  disabled,
  onChange,
}: {
  trigger: TriggerDraft
  inboxId: string
  disabled?: boolean
  onChange: (t: TriggerDraft) => void
}) {
  const events = useEventNames()
  return (
    <>
      <Field>
        <FieldLabel htmlFor="trigger-event">
          <Trans>Starts when</Trans>
        </FieldLabel>
        <PickSelect
          id="trigger-event"
          value={trigger.event}
          disabled={disabled}
          options={Object.entries(events)}
          onChange={(event) => onChange({ ...trigger, event: event as BroadcastTriggerEvent })}
        />
      </Field>
      {trigger.event === "subscribed" && (
        <TriggerList
          inboxId={inboxId}
          value={trigger.list_id}
          disabled={disabled}
          onChange={(list_id) => onChange({ ...trigger, list_id })}
        />
      )}
      {trigger.event === "attribute_changed" && (
        <Field>
          <FieldTitle>
            <Trans>Condition</Trans>
          </FieldTitle>
          <ConditionRow
            c={trigger.condition ?? { attribute: "", op: "eq", value: "" }}
            index={0}
            disabled={disabled}
            onChange={(condition) => onChange({ ...trigger, condition })}
          />
          <FieldDescription>
            <Trans>
              Starts when a change to the person’s attributes makes them match, and they did not match before. People
              who already match when you start it are not included.
            </Trans>
          </FieldDescription>
        </Field>
      )}
    </>
  )
}

export function DelayField({
  value,
  onChange,
  disabled,
}: {
  value: DelayText
  onChange: (d: DelayText) => void
  disabled?: boolean
}) {
  const { t } = useLingui()
  const bad = delayMinutes(value) === null
  const units: [DelayUnit, string][] = [
    ["minutes", t`minutes`],
    ["hours", t`hours`],
    ["days", t`days`],
  ]
  return (
    <Field data-invalid={bad || undefined}>
      <FieldLabel htmlFor="trigger-delay">
        <Trans>Send it after</Trans>
      </FieldLabel>
      <div className="grid grid-cols-2 gap-2">
        <Input
          id="trigger-delay"
          inputMode="numeric"
          value={value.value}
          disabled={disabled}
          maxLength={6}
          aria-invalid={bad || undefined}
          onChange={(e) => onChange({ ...value, value: e.target.value.trim() })}
        />
        <PickSelect
          label={t`Unit`}
          value={value.unit}
          disabled={disabled}
          options={units}
          onChange={(unit) => onChange({ ...value, unit: unit as DelayUnit })}
        />
      </div>
      {bad ? (
        <FieldError>
          <Trans>Use a whole number of at most 365 days.</Trans>
        </FieldError>
      ) : (
        <FieldDescription>
          <Trans>0 sends it as soon as it starts. The longest delay is 365 days.</Trans>
        </FieldDescription>
      )}
    </Field>
  )
}

export function BasisChoice({
  value,
  onChange,
  disabled,
  inboxName,
}: {
  value: BroadcastBasis
  onChange: (b: BroadcastBasis) => void
  disabled?: boolean
  inboxName: string
}) {
  const { t } = useLingui()
  return (
    <RadioCards
      id="basis"
      label={t`Why they get this mail`}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={[
        {
          value: "service",
          title: <Trans>Service mail</Trans>,
          hint: <Trans>About using {inboxName}, sent to everyone who matches. Never advertising.</Trans>,
        },
        {
          value: "marketing",
          title: <Trans>Marketing</Trans>,
          hint: <Trans>Only to people subscribed to the lists you pick. For news, offers and newsletters.</Trans>,
        },
      ]}
    />
  )
}
