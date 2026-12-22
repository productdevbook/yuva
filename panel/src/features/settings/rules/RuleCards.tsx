import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { fromRule, idleValid, isComplete, sanitize, toBody, type Draft } from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import { canTry, TryPast } from "@/features/settings/rules/TryPast"
import { ActionFields, ConditionFields, WhenFields } from "@/features/settings/rules/RuleParts"
import { apiError, useRuleError } from "@/features/settings/rules/ruleError"
import { api, unwrap, type AutomationRule, type AutomationRuleUpdate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export function useDraft(rule: AutomationRule | null) {
  const inboxes = useInboxes().data ?? []
  const [raw, setRaw] = useState<Draft>(() => fromRule(rule))
  const inbox = inboxes.find((i) => i.id === raw.inboxId)
  const draft = sanitize(raw, inbox)
  return {
    draft,
    inbox,
    set: (patch: Partial<Draft>) => setRaw(sanitize({ ...draft, ...patch }, inbox)),
    onInbox: (inboxId: string) =>
      setRaw(
        sanitize(
          { ...draft, inboxId },
          inboxes.find((i) => i.id === inboxId)
        )
      ),
    reset: () => setRaw(fromRule(rule)),
  }
}

function usePatch(rule: AutomationRule) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: AutomationRuleUpdate) =>
      unwrap(
        api.PATCH("/v1/automation-rules/{automationRuleId}", {
          params: { path: { automationRuleId: rule.id } },
          body,
        })
      ),
    keys.automationRules(ws)
  )
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function NameCard({ rule }: { rule: AutomationRule }) {
  const [name, setName] = useState(rule.name)
  const patch = usePatch(rule)
  return (
    <SaveCard
      title={<Trans>Name</Trans>}
      note={<Trans>At most 100 characters.</Trans>}
      changed={name.trim() !== rule.name}
      ready={!!name.trim()}
      saving={patch.isPending}
      error={apiError(patch.error)}
      onCancel={() => setName(rule.name)}
      onSave={() => patch.mutate({ name: name.trim() })}
    >
      <TextField
        id="rule-name"
        label={<span className="sr-only">{<Trans>Name</Trans>}</span>}
        maxLength={100}
        className="max-w-sm"
        value={name}
        onChange={setName}
      />
    </SaveCard>
  )
}

export function WhenCard({ rule }: { rule: AutomationRule }) {
  const d = useDraft(rule)
  const patch = usePatch(rule)
  const saved = toBody(fromRule(rule))
  const body = toBody(d.draft)
  const changed =
    (body.inbox_id ?? "") !== (saved.inbox_id ?? "") ||
    body.trigger !== saved.trigger ||
    body.idle_minutes !== saved.idle_minutes
  const dropped = !same(body.conditions, saved.conditions) || !same(body.actions, saved.actions)
  return (
    <SaveCard
      title={<Trans>When</Trans>}
      text={<Trans>The event that starts the rule and the inbox it watches.</Trans>}
      note={<Trans>Idle rules are checked every 5 minutes, once per quiet period; 5 to 43,200 minutes.</Trans>}
      changed={changed}
      ready={idleValid(d.draft) && d.draft.actions.length > 0}
      saving={patch.isPending}
      error={apiError(patch.error)}
      onCancel={d.reset}
      onSave={() =>
        patch.mutate({
          inbox_id: body.inbox_id ?? null,
          trigger: body.trigger,
          idle_minutes: body.idle_minutes ?? null,
          ...(dropped ? { conditions: body.conditions, actions: body.actions } : {}),
        })
      }
    >
      <WhenFields {...d} />
      {changed && dropped && (
        <p className="text-[13px] text-warn">
          <Trans>Conditions and actions that do not fit this event are taken out when you save.</Trans>
        </p>
      )}
    </SaveCard>
  )
}

export function ConditionsCard({ rule }: { rule: AutomationRule }) {
  const d = useDraft(rule)
  const patch = usePatch(rule)
  const { issue, error, clear } = useRuleError(patch)
  const body = toBody(d.draft)
  const changed = !same(body.conditions, toBody(fromRule(rule)).conditions)
  return (
    <SaveCard
      title={<Trans>If</Trans>}
      text={<Trans>The rule runs when all of these match; with none, on every conversation the event fits.</Trans>}
      note={<Trans>At most 20 conditions.</Trans>}
      changed={changed}
      ready={isComplete(d.draft, isPersonal(d.inbox))}
      saving={patch.isPending}
      error={error}
      onCancel={() => {
        clear()
        d.reset()
      }}
      onSave={() => patch.mutate({ conditions: body.conditions })}
      preview={
        canTry(d.draft.trigger, d.draft.inboxId) && (
          <TryPast inboxId={d.draft.inboxId} trigger={d.draft.trigger} conditions={body.conditions ?? []} />
        )
      }
    >
      <ConditionFields
        {...d}
        issue={issue}
        set={(p) => {
          clear()
          d.set(p)
        }}
      />
    </SaveCard>
  )
}

export function ActionsCard({ rule }: { rule: AutomationRule }) {
  const d = useDraft(rule)
  const patch = usePatch(rule)
  const body = toBody(d.draft)
  const changed = !same(body.actions, toBody(fromRule(rule)).actions)
  return (
    <SaveCard
      title={<Trans>Then</Trans>}
      text={<Trans>The actions run as one change; if one fails, none of them applies.</Trans>}
      note={<Trans>Each action once, at most 10. A note is seen only by the team.</Trans>}
      changed={changed}
      ready={isComplete(d.draft, isPersonal(d.inbox))}
      saving={patch.isPending}
      error={apiError(patch.error)}
      onCancel={d.reset}
      onSave={() => patch.mutate({ actions: body.actions })}
    >
      <ActionFields {...d} />
    </SaveCard>
  )
}

export function EnabledCard({ rule }: { rule: AutomationRule }) {
  const { t } = useLingui()
  const [on, setOn] = useState(rule.enabled)
  const patch = usePatch(rule)
  return (
    <SaveCard
      title={<Trans>On or off</Trans>}
      note={<Trans>The switch in the rules list changes this at once too.</Trans>}
      changed={on !== rule.enabled}
      saving={patch.isPending}
      error={apiError(patch.error)}
      onCancel={() => setOn(rule.enabled)}
      onSave={() => patch.mutate({ enabled: on })}
    >
      <RadioList
        id="rule-enabled"
        label={t`On or off`}
        value={on ? "on" : "off"}
        onChange={(v) => setOn(v === "on")}
        options={[
          { value: "on", title: <Trans>On</Trans>, hint: <Trans>Runs whenever the event and conditions fit.</Trans> },
          { value: "off", title: <Trans>Off</Trans>, hint: <Trans>Never runs; keeps its place in the list.</Trans> },
        ]}
      />
    </SaveCard>
  )
}
