import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { isPersonal } from "@/features/settings/rules/mail"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/rules/queries"
import { RuleDialog } from "@/features/settings/rules/RuleDialog"
import { RunLog } from "@/features/settings/rules/RunLog"
import { LIMIT, useAutomationText } from "@/features/settings/rules/text"
import { api, unwrap, type AutomationRule, type MailFilterSuggestion } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCannedReplies, useInboxes } from "@/lib/workspace"

const byPosition = (a: AutomationRule, b: AutomationRule) => a.position - b.position

function useHeldText() {
  const { t } = useLingui()
  const replies = useCannedReplies().data ?? []
  const authority = useAuthorityCheck()
  return (rule: AutomationRule) => {
    const problem = authority.problem(rule, replies)
    const title = problem?.reply?.title ?? ""
    if (!problem) return undefined
    if (problem.rule && problem.reply)
      return t`This reply will not be sent until an owner or admin saves both this rule and the canned reply ${title}, or bots may send is turned on in the API key settings.`
    return problem.rule
      ? t`This reply will not be sent until an owner or admin saves this rule, or bots may send is turned on in the API key settings.`
      : t`This reply will not be sent until an owner or admin saves the canned reply ${title}, or bots may send is turned on in the API key settings.`
  }
}

export function useRules({
  inboxId,
  prefill,
  onPrefillClose,
}: {
  inboxId?: string
  prefill?: MailFilterSuggestion
  onPrefillClose?: () => void
}) {
  const { t } = useLingui()
  const text = useAutomationText()
  const held = useHeldText()
  const moves = useMoveActions()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const personal = isPersonal(inboxes.find((i) => i.id === inboxId))
  const rules = useAutomationRules(inboxId)
  const everyone = useAutomationRules(undefined, !!inboxId && !personal).data ?? []
  const [editing, setEditing] = useState<AutomationRule | "new" | null>(null)
  const [logging, setLogging] = useState<AutomationRule | null>(null)
  const remove = useChange(
    (automationRuleId: string) =>
      unwrap(api.DELETE("/v1/automation-rules/{automationRuleId}", { params: { path: { automationRuleId } } })),
    keys.automationRules(ws)
  )
  const toggle = useChange(
    ({ id, enabled }: { id: string; enabled: boolean }) =>
      unwrap(
        api.PATCH("/v1/automation-rules/{automationRuleId}", {
          params: { path: { automationRuleId: id } },
          body: { enabled },
        })
      ),
    keys.automationRules(ws)
  )
  const order = useMutation({
    mutationFn: (ids: string[]) => {
      const queue = [...ids]
      const all = everyone.toSorted(byPosition).map((r) => (ids.includes(r.id) ? queue.shift()! : r.id))
      return unwrap(api.PUT("/v1/automation-rules/order", { body: { ids: personal || !inboxId ? ids : all } }))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.automationRules(ws) }),
  })
  const removal: Removal = {
    description: <Trans>Their log goes with them. What they already changed stays. This cannot be undone.</Trans>,
    run: remove.mutateAsync,
  }
  const summary = (r: AutomationRule) => {
    const idle = r.idle_minutes ?? 0
    return [
      inboxId ? undefined : inboxes.find((i) => i.id === r.inbox_id)?.name,
      r.trigger === "idle" ? t`Idle for ${idle} min` : text.trigger[r.trigger],
      r.actions.map((a) => text.action[a.type]).join(", "),
    ]
      .filter(Boolean)
      .join(" · ")
  }
  const shown = (rules.data ?? []).filter((r) => !inboxId || r.trigger === "mail_received")
  const add = shown.length < LIMIT && (
    <Button onClick={() => setEditing("new")}>{inboxId ? <Trans>New filter</Trans> : <Trans>New rule</Trans>}</Button>
  )
  const list = (
    <>
      <Loaded
        query={{ ...rules, data: rules.data && shown }}
        empty={
          inboxId ? (
            <Trans>Filters star, archive, trash, label or hand over mail as it arrives.</Trans>
          ) : (
            <Trans>Rules label, assign, reply or call a webhook when a conversation changes.</Trans>
          )
        }
        action={add}
      >
        {(data) => {
          const rows = data.toSorted(byPosition)
          return (
            <SelectList
              label={inboxId ? t`Filters` : t`Rules`}
              onOpen={(id) => setEditing(rows.find((r) => r.id === id) ?? null)}
              rows={rows.map((r) => {
                const { name } = r
                const problem = held(r)
                return {
                  id: r.id,
                  name,
                  text: problem ? <span className="whitespace-normal text-warn">{problem}</span> : summary(r),
                  end: (
                    <>
                      <Switch
                        aria-label={t`Enabled: ${name}`}
                        checked={r.enabled}
                        disabled={toggle.isPending}
                        onCheckedChange={(enabled) => toggle.mutate({ id: r.id, enabled })}
                      />
                      <RowMenu
                        name={name}
                        actions={[
                          { label: t`Log`, run: () => setLogging(r) },
                          ...moves(
                            rows.map((x) => x.id),
                            r.id,
                            order.mutate,
                            order.isPending
                          ),
                        ]}
                      />
                    </>
                  ),
                }
              })}
              remove={removal}
            />
          )
        }}
      </Loaded>
      <ErrorAlert error={toggle.error ?? order.error} />
      {editing ? (
        <RuleDialog
          rule={editing === "new" ? undefined : editing}
          inboxId={inboxId}
          remove={removal}
          onClose={() => setEditing(null)}
        />
      ) : (
        prefill && <RuleDialog prefill={prefill} inboxId={inboxId} onClose={() => onPrefillClose?.()} />
      )}
      {logging && <RunLog rule={logging} onClose={() => setLogging(null)} />}
    </>
  )
  return { list, add: shown.length > 0 && add }
}
