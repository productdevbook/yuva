import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { PickSelect } from "@/components/PickSelect"
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { LinkForm } from "@/features/linking/LinkForm"
import { FieldRow, ManyField, SwitchField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type ChannelKind, type SlaPolicy } from "@/lib/api"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes, useLabels } from "@/lib/workspace"

const MAX_MINUTES = 525600
const CHANNELS: ChannelKind[] = ["chat", "email", "app", "api"]

type Amount = { value: string; hours: boolean }

function toAmount(minutes: number | undefined): Amount {
  const hours = !!minutes && minutes % 60 === 0
  return { value: minutes === undefined ? "" : String(hours ? minutes / 60 : minutes), hours }
}

function toMinutes({ value, hours }: Amount) {
  return value.trim() ? Number(value) * (hours ? 60 : 1) : undefined
}

function valid(minutes: number | undefined) {
  return minutes === undefined || (Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_MINUTES)
}

function AmountField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string
  label: React.ReactNode
  hint: React.ReactNode
  value: Amount
  onChange: (next: Amount) => void
}) {
  const { t } = useLingui()
  return (
    <FieldRow id={id} label={label} hint={hint}>
      <div className="grid grid-cols-[1fr_8rem] gap-2">
        <Input
          id={id}
          type="number"
          min={1}
          max={MAX_MINUTES}
          value={value.value}
          placeholder={t`Not tracked`}
          aria-invalid={!valid(toMinutes(value)) || undefined}
          onChange={(e) => onChange({ ...value, value: e.target.value })}
        />
        <PickSelect
          label={t`Unit`}
          value={value.hours ? "hours" : "minutes"}
          options={[
            ["minutes", t`minutes`],
            ["hours", t`hours`],
          ]}
          onChange={(unit) => onChange({ ...value, hours: unit === "hours" })}
        />
      </div>
    </FieldRow>
  )
}

export function PolicyDialog({
  policy,
  remove,
  onClose,
}: {
  policy?: SlaPolicy
  remove?: Removal
  onClose: () => void
}) {
  const { t } = useLingui()
  const enums = useEnumText()
  const { workspaceId: ws } = useSession()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const labels = useLabels().data ?? []
  const [name, setName] = useState(policy?.name ?? "")
  const [enabled, setEnabled] = useState(policy?.enabled ?? true)
  const [inboxIds, setInboxIds] = useState(policy?.inbox_ids ?? [])
  const [kinds, setKinds] = useState(policy?.channel_kinds ?? [])
  const [labelIds, setLabelIds] = useState(policy?.label_ids ?? [])
  const [priorities, setPriorities] = useState(policy?.priorities ?? [])
  const [first, setFirst] = useState(toAmount(policy?.first_reply_minutes))
  const [next, setNext] = useState(toAmount(policy?.next_reply_minutes))
  const [resolution, setResolution] = useState(toAmount(policy?.resolution_minutes))
  const [warn, setWarn] = useState(String(policy?.warn_minutes ?? 15))
  const targets = [first, next, resolution].map(toMinutes)
  const [firstMin, nextMin, resolutionMin] = targets
  const warnMin = Number(warn)
  const warnOk = warn.trim() !== "" && Number.isInteger(warnMin) && warnMin >= 0 && warnMin <= 1440
  const save = useChange(
    (): Promise<unknown> => {
      const common = {
        name: name.trim(),
        enabled,
        inbox_ids: inboxIds,
        channel_kinds: kinds,
        label_ids: labelIds,
        priorities,
        warn_minutes: warnMin,
      }
      if (!policy)
        return unwrap(
          api.POST("/v1/sla-policies", {
            body: {
              ...common,
              first_reply_minutes: firstMin,
              next_reply_minutes: nextMin,
              resolution_minutes: resolutionMin,
            },
          })
        )
      return unwrap(
        api.PATCH("/v1/sla-policies/{slaPolicyId}", {
          params: { path: { slaPolicyId: policy.id } },
          body: {
            ...common,
            first_reply_minutes: firstMin ?? null,
            next_reply_minutes: nextMin ?? null,
            resolution_minutes: resolutionMin ?? null,
          },
        })
      )
    },
    keys.slaPolicies(ws),
    keys.conversationLists(ws)
  )
  return (
    <LinkForm
      title={policy ? <Trans>Edit policy</Trans> : <Trans>New policy</Trans>}
      submit={policy ? <Trans>Save</Trans> : <Trans>Create policy</Trans>}
      busy={save.isPending}
      ready={!!name.trim() && targets.every(valid) && targets.some((m) => m !== undefined) && warnOk}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      remove={remove && policy && { ...remove, id: policy.id }}
      onClose={onClose}
    >
      <TextField
        id="sla-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={100}
        value={name}
        placeholder={t`Priority customers`}
        onChange={setName}
      />
      <SwitchField
        id="sla-enabled"
        label={<Trans>Enabled</Trans>}
        hint={<Trans>A policy that is off applies to nothing.</Trans>}
        checked={enabled}
        onChange={setEnabled}
      />
      <FieldSet>
        <FieldLegend>
          <Trans>Targets</Trans>
        </FieldLegend>
        <FieldDescription>
          <Trans>
            Targets count in the business hours of the conversation's inbox, in its time zone. Leave one empty to not
            track it; at least one is required.
          </Trans>
        </FieldDescription>
        <AmountField
          id="sla-first"
          label={<Trans>First reply</Trans>}
          hint={<Trans>From the contact's first message to the first public reply.</Trans>}
          value={first}
          onChange={setFirst}
        />
        <AmountField
          id="sla-next"
          label={<Trans>Next reply</Trans>}
          hint={<Trans>From each later contact message to the reply.</Trans>}
          value={next}
          onChange={setNext}
        />
        <AmountField
          id="sla-resolution"
          label={<Trans>Resolution</Trans>}
          hint={<Trans>From the start of the conversation to its first close.</Trans>}
          value={resolution}
          onChange={setResolution}
        />
        <TextField
          id="sla-warn"
          label={<Trans>Warn before it is due</Trans>}
          hint={<Trans>Minutes before a due time. 0 sends no warning.</Trans>}
          type="number"
          min={0}
          max={1440}
          value={warn}
          onChange={setWarn}
        />
      </FieldSet>
      <FieldSet>
        <FieldLegend>
          <Trans>Applies to</Trans>
        </FieldLegend>
        <FieldDescription>
          <Trans>A conversation must match every row you fill in. Leave a row empty to match anything.</Trans>
        </FieldDescription>
        {inboxes.length > 0 && (
          <ManyField
            id="sla-inbox"
            label={<Trans>Inboxes</Trans>}
            value={inboxIds}
            options={inboxes.map((i) => [i.id, i.name] as const)}
            onChange={setInboxIds}
          />
        )}
        <ManyField
          id="sla-channel"
          label={<Trans>Channels</Trans>}
          value={kinds}
          options={CHANNELS.map((k) => [k, enums.channel[k]] as const)}
          onChange={setKinds}
        />
        {labels.length > 0 && (
          <ManyField
            id="sla-label"
            label={<Trans>Labels</Trans>}
            hint={<Trans>Any of the labels you pick.</Trans>}
            value={labelIds}
            options={labels.map((l) => [l.id, l.name] as const)}
            onChange={setLabelIds}
          />
        )}
        <ManyField
          id="sla-priority"
          label={<Trans>Priority</Trans>}
          value={priorities}
          options={PRIORITIES.map((p) => [p, enums.priority[p]] as const)}
          onChange={setPriorities}
        />
      </FieldSet>
    </LinkForm>
  )
}
