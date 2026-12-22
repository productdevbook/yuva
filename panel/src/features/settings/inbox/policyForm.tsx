import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { FieldRow, ManyField } from "@/features/settings/inputs"
import type { ChannelKind, Priority, SlaPolicy } from "@/lib/api"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { formatDuration } from "@/lib/format"
import { isSupport, memberName, useInboxes, useLabels, useMembers } from "@/lib/workspace"

const MAX_MINUTES = 525600
export const MAX_NOTIFIED = 50
const CHANNELS: ChannelKind[] = ["chat", "email", "app", "api"]

export type Amount = { value: string; hours: boolean }

function toAmount(minutes: number | undefined): Amount {
  const hours = !!minutes && minutes % 60 === 0
  return { value: minutes === undefined ? "" : String(hours ? minutes / 60 : minutes), hours }
}

function toMinutes({ value, hours }: Amount) {
  return value.trim() ? Number(value) * (hours ? 60 : 1) : undefined
}

function validMinutes(minutes: number | undefined) {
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
      <div className="grid max-w-64 grid-cols-[1fr_7rem] gap-2">
        <Input
          id={id}
          type="number"
          min={1}
          max={MAX_MINUTES}
          value={value.value}
          placeholder={t`Not tracked`}
          aria-invalid={!validMinutes(toMinutes(value)) || undefined}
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

export type Targets = { first: Amount; next: Amount; resolution: Amount; warn: string }

export function targetsOf(p?: SlaPolicy): Targets {
  return {
    first: toAmount(p?.first_reply_minutes),
    next: toAmount(p?.next_reply_minutes),
    resolution: toAmount(p?.resolution_minutes),
    warn: String(p?.warn_minutes ?? 15),
  }
}

export function checkTargets(x: Targets) {
  const [first, next, resolution] = [x.first, x.next, x.resolution].map(toMinutes)
  const warn = Number(x.warn)
  const warnOk = x.warn.trim() !== "" && Number.isInteger(warn) && warn >= 0 && warn <= 1440
  const all = [first, next, resolution]
  return {
    first,
    next,
    resolution,
    warn,
    ok: all.every(validMinutes) && all.some((m) => m !== undefined) && warnOk,
  }
}

export function TargetsFields({ value, onChange }: { value: Targets; onChange: (next: Targets) => void }) {
  const set = (p: Partial<Targets>) => onChange({ ...value, ...p })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AmountField
        id="sla-first"
        label={<Trans>First reply</Trans>}
        hint={<Trans>From the contact's first message to the first public reply.</Trans>}
        value={value.first}
        onChange={(first) => set({ first })}
      />
      <AmountField
        id="sla-next"
        label={<Trans>Next reply</Trans>}
        hint={<Trans>From each later contact message to the reply.</Trans>}
        value={value.next}
        onChange={(next) => set({ next })}
      />
      <AmountField
        id="sla-resolution"
        label={<Trans>Resolution</Trans>}
        hint={<Trans>From the start of the conversation to its first close.</Trans>}
        value={value.resolution}
        onChange={(resolution) => set({ resolution })}
      />
      <FieldRow
        id="sla-warn"
        label={<Trans>Warn before it is due</Trans>}
        hint={<Trans>Minutes before a due time. 0 sends no warning.</Trans>}
      >
        <Input
          id="sla-warn"
          type="number"
          min={0}
          max={1440}
          className="max-w-28"
          value={value.warn}
          onChange={(e) => set({ warn: e.target.value })}
        />
      </FieldRow>
    </div>
  )
}

export function usePolicyText() {
  const { t, i18n } = useLingui()
  const length = (minutes: number) => formatDuration(minutes * 60, i18n.locale)
  return (p: SlaPolicy) => {
    const first = p.first_reply_minutes !== undefined && length(p.first_reply_minutes)
    const next = p.next_reply_minutes !== undefined && length(p.next_reply_minutes)
    const resolution = p.resolution_minutes !== undefined && length(p.resolution_minutes)
    return [
      first && t`first reply ${first}`,
      next && t`next replies ${next}`,
      resolution && t`resolution ${resolution}`,
    ]
      .filter(Boolean)
      .join(", ")
  }
}

export type Scope = { inboxIds: string[]; kinds: ChannelKind[]; labelIds: string[]; priorities: Priority[] }

export function scopeOf(p?: SlaPolicy): Scope {
  return {
    inboxIds: p?.inbox_ids ?? [],
    kinds: p?.channel_kinds ?? [],
    labelIds: p?.label_ids ?? [],
    priorities: p?.priorities ?? [],
  }
}

export function scopeBody(s: Scope) {
  return { inbox_ids: s.inboxIds, channel_kinds: s.kinds, label_ids: s.labelIds, priorities: s.priorities }
}

export function ScopeFields({ value, onChange }: { value: Scope; onChange: (next: Scope) => void }) {
  const enums = useEnumText()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const labels = useLabels().data ?? []
  const set = (p: Partial<Scope>) => onChange({ ...value, ...p })
  return (
    <>
      {inboxes.length > 0 && (
        <ManyField
          id="sla-inbox"
          label={<Trans>Inboxes</Trans>}
          value={value.inboxIds}
          options={inboxes.map((i) => [i.id, i.name] as const)}
          onChange={(inboxIds) => set({ inboxIds })}
        />
      )}
      <ManyField
        id="sla-channel"
        label={<Trans>Channels</Trans>}
        value={value.kinds}
        options={CHANNELS.map((k) => [k, enums.channel[k]] as const)}
        onChange={(kinds) => set({ kinds })}
      />
      {labels.length > 0 && (
        <ManyField
          id="sla-label"
          label={<Trans>Labels</Trans>}
          hint={<Trans>Any of the labels you pick.</Trans>}
          value={value.labelIds}
          options={labels.map((l) => [l.id, l.name] as const)}
          onChange={(labelIds) => set({ labelIds })}
        />
      )}
      <ManyField
        id="sla-priority"
        label={<Trans>Priority</Trans>}
        value={value.priorities}
        options={PRIORITIES.map((p) => [p, enums.priority[p]] as const)}
        onChange={(priorities) => set({ priorities })}
      />
    </>
  )
}

export function useCurrentMembers() {
  const members = useMembers().data
  return (ids: string[]) => (members ? ids.filter((id) => members.some((m) => m.id === id)) : ids)
}

export function NotifyFields({
  label,
  value,
  onChange,
}: {
  label: React.ReactNode
  value: string[]
  onChange: (next: string[]) => void
}) {
  const members = useMembers().data ?? []
  return (
    <ManyField
      id="sla-notify"
      label={label}
      hint={value.length === 0 && <Trans>With nobody picked, everyone with access to the inbox is notified.</Trans>}
      error={value.length > MAX_NOTIFIED && <NotifyLimit />}
      value={value}
      options={members.map((m) => [m.id, memberName(m)] as const)}
      onChange={onChange}
    />
  )
}

export function NotifyLimit() {
  return <Trans>At most 50 members; one without access to the inbox is passed over.</Trans>
}
