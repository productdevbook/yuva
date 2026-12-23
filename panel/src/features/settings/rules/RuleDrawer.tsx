import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { isComplete, toBody } from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import { useRuleError } from "@/features/settings/rules/ruleError"
import { useDraft } from "@/features/settings/rules/RuleCards"
import { ActionFields, ConditionFields, WhenFields } from "@/features/settings/rules/RuleParts"
import { canTry, TryPast } from "@/features/settings/rules/TryPast"
import { api, unwrap, type AutomationRule } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function RuleDrawer({ rule, onClose }: { rule: AutomationRule | null; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [ask, dialog] = useConfirm()
  const form = useDraft(rule)
  const body = toBody(form.draft)
  const save = useChange(
    () =>
      rule
        ? unwrap(
            api.PATCH("/v1/automation-rules/{automationRuleId}", {
              params: { path: { automationRuleId: rule.id } },
              body: {
                name: body.name,
                inbox_id: body.inbox_id ?? null,
                trigger: body.trigger,
                idle_minutes: body.idle_minutes ?? null,
                conditions: body.conditions,
                actions: body.actions,
              },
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
  const d: typeof form = {
    ...form,
    set: (p) => {
      clear()
      form.set(p)
    },
    onInbox: (inboxId) => {
      clear()
      form.onInbox(inboxId)
    },
  }
  const ready = !!d.draft.name.trim() && isComplete(d.draft, isPersonal(d.inbox)) && !save.isPending
  return (
    <SheetPage
      title={rule ? rule.name : <Trans>New rule</Trans>}
      onClose={onClose}
      footer={
        <>
          {rule && (
            <Button
              variant="outline"
              onClick={() =>
                ask({
                  title: t`Delete the rule ${rule.name}?`,
                  description: <Trans>Its log goes with it. What it already changed stays in conversations.</Trans>,
                  confirm: <Trans>Delete</Trans>,
                  run: () => remove.mutateAsync().then(onClose),
                })
              }
            >
              <Trash2Icon data-icon="inline-start" />
              <Trans>Delete</Trans>
            </Button>
          )}
          <span className="ms-auto flex gap-2">
            <Button variant="outline" onClick={onClose}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              disabled={!ready}
              onClick={() =>
                save.mutate(undefined, {
                  onSuccess: () => {
                    toast(t`Saved`)
                    onClose()
                  },
                })
              }
            >
              {save.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Save</Trans>
            </Button>
          </span>
        </>
      }
    >
      <TextField
        id="rule-drawer-name"
        label={<Trans>Name</Trans>}
        autoFocus={!rule}
        maxLength={100}
        value={d.draft.name}
        placeholder={t`Close idle conversations`}
        onChange={(value) => d.set({ name: value })}
      />
      <WhenFields {...d} chips />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          <Trans>If all of these match</Trans>
        </span>
        <ConditionFields {...d} issue={issue} />
        {canTry(d.draft.trigger, d.draft.inboxId) && (
          <TryPast inboxId={d.draft.inboxId} trigger={d.draft.trigger} conditions={body.conditions ?? []} />
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          <Trans>Then</Trans>
        </span>
        <ActionFields {...d} />
      </div>
      <ErrorAlert error={error} />
      {dialog}
    </SheetPage>
  )
}
