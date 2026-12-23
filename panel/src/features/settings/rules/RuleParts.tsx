import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"

import { ChipPick } from "@/components/ChipPick"
import { PickSelect } from "@/components/PickSelect"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAiOff } from "@/features/settings/ai/useAi"
import { FieldRow } from "@/features/settings/inputs"
import { ActionRow } from "@/features/settings/rules/ActionRow"
import { ConditionRow } from "@/features/settings/rules/ConditionRow"
import {
  actionTypes,
  blankAction,
  blankCondition,
  blocked,
  conditionFields,
  idleValid,
  type Draft,
} from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import type { ConditionIssue } from "@/features/settings/rules/ruleError"
import {
  MAX_ACTIONS,
  MAX_CONDITIONS,
  MAX_IDLE,
  MIN_IDLE,
  TRIGGERS,
  useAutomationText,
} from "@/features/settings/rules/text"
import type { AutomationActionType, AutomationTrigger, Inbox } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

export const EVERY = "every"

export type PartProps = { draft: Draft; set: (patch: Partial<Draft>) => void; inbox: Inbox | undefined }

export function useRuleInbox(inboxId: string) {
  return (useInboxes().data ?? []).find((i) => i.id === inboxId)
}

export function WhenFields({
  draft,
  set,
  inbox,
  onInbox,
  chips,
}: PartProps & { onInbox: (inboxId: string) => void; chips?: boolean }) {
  const { t, i18n } = useLingui()
  const text = useAutomationText()
  const inboxes = useInboxes().data ?? []
  const noAi = useAiOff()
  const personal = isPersonal(inbox)
  const triggers = personal
    ? (["mail_received"] as const)
    : TRIGGERS.filter((x) => {
        const mail = inbox?.purpose === "mail"
        return x === draft.trigger || (x === "mail_received" ? mail : x !== "ai_handed_over" || (!mail && !noAi))
      })
  const idle = Number(draft.idle)
  return (
    <>
      <FieldRow id="rule-inbox" label={<Trans>Inbox</Trans>}>
        <div className="max-w-sm">
          <PickSelect
            id="rule-inbox"
            value={draft.inboxId || EVERY}
            options={[[EVERY, t`Every inbox`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
            onChange={(v) => onInbox(v === EVERY ? "" : v)}
          />
        </div>
      </FieldRow>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          <Trans>Event</Trans>
        </span>
        {chips ? (
          <ChipPick
            label={t`Event`}
            value={draft.trigger}
            options={triggers.map((x) => [x, text.trigger[x]] as const)}
            onChange={(trigger: AutomationTrigger) => set({ trigger })}
          />
        ) : (
          <RadioList
            id="rule-trigger"
            label={t`Event`}
            value={draft.trigger}
            onChange={(trigger: AutomationTrigger) => set({ trigger })}
            options={triggers.map((x) => ({ value: x, title: text.trigger[x] }))}
          />
        )}
        {draft.trigger === "idle" && (
          <div className={chips ? "flex flex-wrap items-center gap-2" : "flex flex-wrap items-center gap-2 ps-6"}>
            <Input
              type="number"
              aria-label={t`Quiet for (minutes)`}
              min={MIN_IDLE}
              max={MAX_IDLE}
              className="w-28"
              value={draft.idle}
              aria-invalid={!idleValid(draft) || undefined}
              onChange={(e) => set({ idle: e.target.value })}
            />
            <span className="text-[13px] text-muted-foreground">
              <Trans>quiet minutes</Trans>
              {idleValid(draft) && ` · ${formatSpan(idle * 60, i18n.locale)}`}
            </span>
          </div>
        )}
      </div>
    </>
  )
}

export function ConditionFields({ draft, set, issue }: PartProps & { issue?: ConditionIssue }) {
  const noAi = useAiOff()
  return (
    <>
      {draft.conditions.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          <Trans>No conditions: the rule runs for every conversation the trigger fits.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {draft.conditions.map((c, n) => (
            <ConditionRow
              key={c.id}
              c={c}
              fields={conditionFields(draft.trigger).filter(
                (f) => f !== "ai_state" || f === c.field || (draft.trigger !== "mail_received" && !noAi)
              )}
              error={issue?.at === n ? issue.text : undefined}
              onChange={(next) => set({ conditions: draft.conditions.map((x) => (x.id === c.id ? next : x)) })}
              onRemove={() => set({ conditions: draft.conditions.filter((x) => x.id !== c.id) })}
            />
          ))}
        </ul>
      )}
      {draft.conditions.length < MAX_CONDITIONS && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start max-sm:h-10"
          onClick={() => set({ conditions: [...draft.conditions, blankCondition("channel_kind")] })}
        >
          <PlusIcon data-icon="inline-start" />
          <Trans>Add condition</Trans>
        </Button>
      )}
    </>
  )
}

export function ActionFields({ draft, set, inbox }: PartProps) {
  const { t } = useLingui()
  const text = useAutomationText()
  const personal = isPersonal(inbox)
  const taken = draft.actions.map((a) => a.type)
  const addable = actionTypes(draft.trigger, personal).filter((type) => !blocked(type, taken))
  return (
    <>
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
      {draft.actions.length < MAX_ACTIONS && addable.length > 0 && (
        <div className="max-w-xs">
          <PickSelect
            label={t`Add an action`}
            placeholder={t`Add an action`}
            value=""
            options={addable.map((x) => [x, text.action[x]])}
            onChange={(type) => set({ actions: [...draft.actions, blankAction(type as AutomationActionType)] })}
          />
        </div>
      )}
    </>
  )
}
