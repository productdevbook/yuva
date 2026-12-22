import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ConfirmButton, EditorRow } from "@/components/SettingsBlocks"
import { Input } from "@/components/ui/input"
import { useChange } from "@/features/settings/queries"
import { fromRule, isComplete, sanitize, toBody, type Draft } from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import { useRuleError } from "@/features/settings/rules/ruleError"
import { ActionFields, ConditionFields } from "@/features/settings/rules/RuleParts"
import { useAutomationText } from "@/features/settings/rules/text"
import { api, unwrap, type AutomationRule, type Inbox, type MailFilterSuggestion } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { TryPast } from "@/features/settings/rules/TryPast"

function Line({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
      <span className="pt-1.5 text-[13px] font-medium">{label}</span>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  )
}

export function FilterEditor({
  inbox,
  rule,
  prefill,
  onClose,
}: {
  inbox: Inbox
  rule?: AutomationRule
  prefill?: MailFilterSuggestion
  onClose: () => void
}) {
  const { t } = useLingui()
  const text = useAutomationText()
  const { workspaceId: ws } = useSession()
  const [raw, setRaw] = useState<Draft>(() => ({
    ...fromRule(rule ?? prefill ?? null),
    inboxId: inbox.id,
    trigger: "mail_received",
  }))
  const draft = sanitize(raw, inbox)
  const body = toBody(draft)
  const saved = rule ? JSON.stringify(toBody(fromRule(rule))) : ""
  const changed = !rule || JSON.stringify(body) !== saved
  const save = useChange(
    (): Promise<unknown> =>
      rule
        ? unwrap(
            api.PATCH("/v1/automation-rules/{automationRuleId}", {
              params: { path: { automationRuleId: rule.id } },
              body: { ...body, inbox_id: inbox.id, idle_minutes: null },
            })
          )
        : unwrap(api.POST("/v1/automation-rules", { body })),
    keys.automationRules(ws)
  )
  const remove = useChange(
    () =>
      unwrap(
        api.DELETE("/v1/automation-rules/{automationRuleId}", {
          params: { path: { automationRuleId: rule?.id ?? "" } },
        })
      ),
    keys.automationRules(ws)
  )
  const { issue, error, clear } = useRuleError(save)
  const set = (patch: Partial<Draft>) => {
    clear()
    setRaw(sanitize({ ...draft, ...patch }, inbox))
  }
  const name = rule?.name ?? ""
  return (
    <EditorRow
      label={
        <Input
          aria-label={t`Name`}
          autoFocus
          maxLength={100}
          placeholder={t`Supplier invoices`}
          className="max-w-md"
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      }
      changed={changed}
      ready={changed && isComplete(draft, isPersonal(inbox))}
      saving={save.isPending}
      error={error}
      submit={rule ? undefined : <Trans>Create filter</Trans>}
      onCancel={onClose}
      onSave={() => save.mutate(undefined, { onSuccess: onClose })}
      preview={<TryPast inboxId={inbox.id} trigger="mail_received" conditions={body.conditions ?? []} />}
      remove={
        rule && (
          <ConfirmButton
            variant="ghost"
            title={t`Delete the filter ${name}?`}
            description={<Trans>Its log goes with it. What it already did to mail stays.</Trans>}
            confirm={<Trans>Delete</Trans>}
            run={() => remove.mutateAsync()}
          >
            <Trans>Delete…</Trans>
          </ConfirmButton>
        )
      }
    >
      <Line label={<Trans>When</Trans>}>
        <p className="pt-1.5 text-sm">
          {text.trigger.mail_received} · <span className="text-muted-foreground">{inbox.name}</span>
        </p>
      </Line>
      <Line label={<Trans>If</Trans>}>
        <ConditionFields draft={draft} set={set} inbox={inbox} issue={issue} />
        <p className="text-xs text-muted-foreground">
          <Trans>All must match; at most 20 conditions; text from 3 to 200 characters.</Trans>
        </p>
      </Line>
      <Line label={<Trans>Then</Trans>}>
        <ActionFields draft={draft} set={set} inbox={inbox} />
        <p className="text-xs text-muted-foreground">
          <Trans>Each action once, at most 10; if one fails, none of them applies.</Trans>
        </p>
      </Line>
    </EditorRow>
  )
}
