import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import {
  checkTargets,
  MAX_NOTIFIED,
  NotifyFields,
  NotifyLimit,
  ScopeFields,
  scopeBody,
  scopeOf,
  TargetsFields,
  targetsOf,
  useCurrentMembers,
  type Scope,
} from "@/features/settings/inbox/policyForm"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type SlaPolicy, type SlaPolicyUpdate } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useLabels } from "@/lib/workspace"

export function useScopeText() {
  const { t, i18n } = useLingui()
  const enums = useEnumText()
  const inboxes = useInboxes().data ?? []
  const labels = useLabels().data ?? []
  const list = (items: string[]) => new Intl.ListFormat(i18n.locale, { type: "disjunction" }).format(items)
  return (s: Scope) => {
    const parts = [
      s.inboxIds.length > 0 && t`in ${list(s.inboxIds.map((id) => inboxes.find((x) => x.id === id)?.name ?? "?"))}`,
      s.kinds.length > 0 && t`by ${list(s.kinds.map((k) => enums.channel[k]))}`,
      s.labelIds.length > 0 &&
        t`labelled ${list(s.labelIds.map((id) => labels.find((l) => l.id === id)?.name ?? "?"))}`,
      s.priorities.length > 0 && t`with priority ${list(s.priorities.map((p) => enums.priority[p]))}`,
    ].filter(Boolean)
    return parts.length === 0 ? t`Every conversation` : t`Conversations ${parts.join(", ")}`
  }
}

function usePatch(policy: SlaPolicy) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: SlaPolicyUpdate) =>
      unwrap(api.PATCH("/v1/sla-policies/{slaPolicyId}", { params: { path: { slaPolicyId: policy.id } }, body })),
    keys.slaPolicies(ws),
    keys.conversationLists(ws)
  )
}

export function NameCard({ policy }: { policy: SlaPolicy }) {
  const [name, setName] = useState(policy.name)
  const patch = usePatch(policy)
  return (
    <SaveCard
      title={<Trans>Name</Trans>}
      note={<Trans>At most 100 characters.</Trans>}
      changed={name.trim() !== policy.name}
      ready={!!name.trim()}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setName(policy.name)}
      onSave={() => patch.mutate({ name: name.trim() })}
    >
      <TextField
        id="sla-name"
        label={<span className="sr-only">{<Trans>Name</Trans>}</span>}
        maxLength={100}
        className="max-w-sm"
        value={name}
        onChange={setName}
      />
    </SaveCard>
  )
}

export function TargetsCard({ policy }: { policy: SlaPolicy }) {
  const [value, setValue] = useState(() => targetsOf(policy))
  const patch = usePatch(policy)
  const c = checkTargets(value)
  const saved = checkTargets(targetsOf(policy))
  const changed =
    c.first !== saved.first || c.next !== saved.next || c.resolution !== saved.resolution || c.warn !== saved.warn
  return (
    <SaveCard
      title={<Trans>Targets</Trans>}
      text={
        <Trans>
          Counted in the business hours and time zone of the conversation's inbox. Leave a target empty to not track it.
        </Trans>
      }
      note={<Trans>At least one target; each up to 525,600 minutes. Warning from 0 to 1,440 minutes.</Trans>}
      changed={changed}
      ready={c.ok}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setValue(targetsOf(policy))}
      onSave={() =>
        patch.mutate({
          first_reply_minutes: c.first ?? null,
          next_reply_minutes: c.next ?? null,
          resolution_minutes: c.resolution ?? null,
          warn_minutes: c.warn,
        })
      }
    >
      <TargetsFields value={value} onChange={setValue} />
    </SaveCard>
  )
}

export function ScopeCard({ policy }: { policy: SlaPolicy }) {
  const [value, setValue] = useState(() => scopeOf(policy))
  const patch = usePatch(policy)
  const changed = JSON.stringify(value) !== JSON.stringify(scopeOf(policy))
  return (
    <SaveCard
      title={<Trans>Applies to</Trans>}
      text={<Trans>A conversation must match every group you pick from; an empty group matches anything.</Trans>}
      note={<Trans>With no inbox and no channel picked, it applies in all of them.</Trans>}
      changed={changed}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setValue(scopeOf(policy))}
      onSave={() => patch.mutate(scopeBody(value))}
    >
      <ScopeFields value={value} onChange={setValue} />
    </SaveCard>
  )
}

export function NotifyCard({ policy }: { policy: SlaPolicy }) {
  const [picked, setPicked] = useState(policy.notify_member_ids)
  const current = useCurrentMembers()
  const patch = usePatch(policy)
  const value = current(picked)
  const saved = current(policy.notify_member_ids)
  const changed = value.toSorted().join() !== saved.toSorted().join()
  return (
    <SaveCard
      title={<Trans>Notify when unassigned</Trans>}
      text={
        <Trans>
          Who hears that a target is due soon or missed while the conversation has neither an assignee nor a team.
        </Trans>
      }
      note={<NotifyLimit />}
      changed={changed}
      ready={value.length <= MAX_NOTIFIED}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setPicked(policy.notify_member_ids)}
      onSave={() => patch.mutate({ notify_member_ids: value })}
    >
      <NotifyFields
        label={
          <span className="sr-only">
            <Trans>Notify when unassigned</Trans>
          </span>
        }
        value={value}
        onChange={setPicked}
      />
    </SaveCard>
  )
}

export function EnabledCard({ policy }: { policy: SlaPolicy }) {
  const { t } = useLingui()
  const [on, setOn] = useState(policy.enabled)
  const patch = usePatch(policy)
  return (
    <SaveCard
      title={<Trans>On or off</Trans>}
      note={<Trans>A policy that is off keeps its place in the list.</Trans>}
      changed={on !== policy.enabled}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setOn(policy.enabled)}
      onSave={() => patch.mutate({ enabled: on })}
    >
      <RadioList
        id="sla-enabled"
        label={t`On or off`}
        value={on ? "on" : "off"}
        onChange={(v) => setOn(v === "on")}
        options={[
          { value: "on", title: <Trans>On</Trans>, hint: <Trans>Applies to the conversations it matches.</Trans> },
          {
            value: "off",
            title: <Trans>Off</Trans>,
            hint: <Trans>Applies to nothing; the next policies are tried.</Trans>,
          },
        ]}
      />
    </SaveCard>
  )
}
