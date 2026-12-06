import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { Choices } from "@/components/Choices"
import { PickSelect } from "@/components/PickSelect"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { LinkForm } from "@/features/linking/LinkForm"
import { SwitchField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { ActionRow } from "@/features/settings/rules/ActionRow"
import { ConditionRow } from "@/features/settings/rules/ConditionRow"
import {
  actionTypes,
  blankAction,
  blankCondition,
  blocked,
  conditionFields,
  fromRule,
  idleValid,
  isComplete,
  sanitize,
  toBody,
  type Draft,
} from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import { useAuthorityCheck } from "@/features/settings/rules/queries"
import {
  MAX_ACTIONS,
  MAX_CONDITIONS,
  MAX_IDLE,
  MIN_IDLE,
  TRIGGERS,
  useAutomationText,
} from "@/features/settings/rules/text"
import {
  api,
  ApiError,
  unwrap,
  type AutomationActionType,
  type AutomationRule,
  type AutomationTrigger,
  type MailFilterSuggestion,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCannedReplies, useInboxes } from "@/lib/workspace"

export function RuleDialog({
  rule,
  prefill,
  inboxId: fixed,
  remove,
  onClose,
}: {
  rule?: AutomationRule
  remove?: Removal
  prefill?: MailFilterSuggestion
  inboxId?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const text = useAutomationText()
  const { workspaceId: ws, membership } = useSession()
  const inboxes = useInboxes().data ?? []
  const replies = useCannedReplies().data ?? []
  const authority = useAuthorityCheck()
  const [raw, setRaw] = useState<Draft>(() => {
    const d = fromRule(rule ?? prefill ?? null)
    if (rule || !fixed) return d
    return { ...d, inboxId: fixed, trigger: prefill ? d.trigger : "mail_received" }
  })
  const [one, setOne] = useState(!!(rule?.inbox_id || prefill || fixed))
  const inbox = inboxes.find((i) => one && i.id === raw.inboxId)
  const personal = isPersonal(inbox)
  const draft = sanitize({ ...raw, inboxId: one ? raw.inboxId : "" }, inbox)
  const set = (patch: Partial<Draft>) => setRaw(sanitize({ ...draft, ...patch }, inbox))
  const body = toBody(draft)
  const taken = draft.actions.map((a) => a.type)
  const addable = actionTypes(draft.trigger, personal).filter((type) => !blocked(type, taken))
  const triggers = personal
    ? (["mail_received"] as const)
    : TRIGGERS.filter((x) => x !== "mail_received" || inbox?.purpose === "mail")
  const held = authority.problem(
    { actions: body.actions, saved_by: { type: "member", member_id: membership.member_id } },
    replies
  )?.reply?.title
  const save = useChange(
    (): Promise<unknown> =>
      rule
        ? unwrap(
            api.PATCH("/v1/automation-rules/{automationRuleId}", {
              params: { path: { automationRuleId: rule.id } },
              body: { ...body, inbox_id: body.inbox_id ?? null, idle_minutes: body.idle_minutes ?? null },
            })
          )
        : unwrap(api.POST("/v1/automation-rules", { body })),
    keys.automationRules(ws)
  )
  const error = save.error
  return (
    <LinkForm
      title={
        fixed ? (
          rule ? (
            <Trans>Edit filter</Trans>
          ) : (
            <Trans>New filter</Trans>
          )
        ) : rule ? (
          <Trans>Edit rule</Trans>
        ) : (
          <Trans>New rule</Trans>
        )
      }
      submit={rule ? <Trans>Save</Trans> : fixed ? <Trans>Create filter</Trans> : <Trans>Create rule</Trans>}
      busy={save.isPending}
      ready={isComplete(draft, personal) && (!one || !!draft.inboxId)}
      error={(error instanceof ApiError && error.status === 400 && error.detail) || error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      remove={remove && rule && { ...remove, id: rule.id }}
      onClose={onClose}
    >
      <TextField
        id="rule-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={100}
        value={draft.name}
        placeholder={t`Close idle conversations`}
        onChange={(name) => set({ name })}
      />
      {!fixed && (
        <Field>
          <FieldLabel>
            <Trans>Applies to</Trans>
          </FieldLabel>
          <Choices
            label={t`Applies to`}
            value={one ? "one" : "all"}
            options={[
              ["all", t`Every inbox`],
              ["one", t`One inbox`],
            ]}
            onChange={(v) => {
              setOne(v === "one")
              setRaw(draft)
            }}
          />
          {one && (
            <PickSelect
              label={t`Inbox`}
              placeholder={t`Pick an inbox`}
              value={draft.inboxId}
              options={inboxes.map((i) => [i.id, i.name])}
              onChange={(inboxId) =>
                setRaw(
                  sanitize(
                    { ...draft, inboxId },
                    inboxes.find((i) => i.id === inboxId)
                  )
                )
              }
            />
          )}
        </Field>
      )}
      <FieldSet>
        <FieldLegend>
          <Trans>When</Trans>
        </FieldLegend>
        <PickSelect
          label={t`Trigger`}
          value={draft.trigger}
          options={triggers.map((x) => [x, text.trigger[x]])}
          onChange={(trigger) => set({ trigger: trigger as AutomationTrigger })}
        />
        {draft.trigger === "idle" && (
          <TextField
            id="rule-idle"
            label={<Trans>Quiet for (minutes)</Trans>}
            hint={<Trans>Checked every 5 minutes, once per quiet period. Only open and pending conversations.</Trans>}
            type="number"
            min={MIN_IDLE}
            max={MAX_IDLE}
            value={draft.idle}
            aria-invalid={!idleValid(draft) || undefined}
            onChange={(idle) => set({ idle })}
          />
        )}
      </FieldSet>
      <FieldSet>
        <FieldLegend>
          <Trans>If all of these match</Trans>
        </FieldLegend>
        {draft.conditions.length === 0 ? (
          <FieldDescription>
            <Trans>No conditions: the rule runs for every conversation the trigger fits.</Trans>
          </FieldDescription>
        ) : (
          <ul className="flex flex-col gap-3">
            {draft.conditions.map((c) => (
              <ConditionRow
                key={c.id}
                c={c}
                fields={conditionFields(draft.trigger)}
                onChange={(next) => set({ conditions: draft.conditions.map((x) => (x.id === c.id ? next : x)) })}
                onRemove={() => set({ conditions: draft.conditions.filter((x) => x.id !== c.id) })}
              />
            ))}
          </ul>
        )}
        {draft.conditions.length < MAX_CONDITIONS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => set({ conditions: [...draft.conditions, blankCondition("channel_kind")] })}
          >
            <PlusIcon data-icon="inline-start" />
            <Trans>Add condition</Trans>
          </Button>
        )}
      </FieldSet>
      <FieldSet>
        <FieldLegend>
          <Trans>Then</Trans>
        </FieldLegend>
        {draft.actions.length > 0 && (
          <ul className="flex flex-col gap-3">
            {draft.actions.map((a) => (
              <ActionRow
                key={a.id}
                a={a}
                inboxId={draft.inboxId}
                personal={personal}
                onChange={(next) => set({ actions: draft.actions.map((x) => (x.id === a.id ? next : x)) })}
                onRemove={() => set({ actions: draft.actions.filter((x) => x.id !== a.id) })}
              />
            ))}
          </ul>
        )}
        {draft.actions.length < MAX_ACTIONS && (
          <PickSelect
            label={t`Add an action`}
            placeholder={t`Add an action`}
            value=""
            options={addable.map((x) => [x, text.action[x]])}
            onChange={(type) => set({ actions: [...draft.actions, blankAction(type as AutomationActionType)] })}
          />
        )}
        <FieldDescription>
          <Trans>Each action once, at most 10. Actions run as one change; if one fails, none of them applies.</Trans>
        </FieldDescription>
      </FieldSet>
      {held && (
        <Alert>
          <AlertDescription>
            <Trans>
              This reply will not be sent until an owner or admin saves {held}, or bots may send is turned on in the API
              key settings.
            </Trans>
          </AlertDescription>
        </Alert>
      )}
      <SwitchField
        id="rule-enabled"
        label={<Trans>Enabled</Trans>}
        hint={<Trans>A rule that is off never runs. Rules run in the order of the list.</Trans>}
        checked={draft.enabled}
        onChange={(enabled) => set({ enabled })}
      />
    </LinkForm>
  )
}
