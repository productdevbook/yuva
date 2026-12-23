import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListEmpty } from "@/components/List"
import { SettingCard } from "@/components/SettingRow"
import { Pill } from "@/components/Pill"
import { Toggle } from "@/components/Toggle"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/rules/queries"
import { LIMIT, useAutomationText } from "@/features/settings/rules/text"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type AutomationRule } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useCannedReplies, useInboxes } from "@/lib/workspace"
import { RunLine } from "@/features/settings/rules/RunFigures"
import { RuleDrawer } from "@/features/settings/rules/RuleDrawer"
import { useDrawer } from "@/features/public/useDrawer"

const LIST = "/settings/automation"

export function RulesPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const text = useAutomationText()
  const moves = useMoveActions()
  const authority = useAuthorityCheck()
  const replies = useCannedReplies().data ?? []
  const inboxes = useInboxes().data ?? []
  const rules = useAutomationRules()
  const drawer = useDrawer("rule")
  const open = drawer.id === "new" ? null : rules.data?.find((r) => r.id === drawer.id)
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
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/automation-rules/order", { body: { ids } })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.automationRules(ws) }),
  })
  const summary = (r: AutomationRule) => {
    const idle = r.idle_minutes ?? 0
    return [
      inboxes.find((i) => i.id === r.inbox_id)?.name,
      r.trigger === "idle" ? t`Idle for ${idle} min` : text.trigger[r.trigger],
      r.actions.map((a) => text.action[a.type]).join(", "),
    ]
      .filter(Boolean)
      .join(" · ")
  }
  const count = rules.data?.length ?? 0
  const add = count < LIMIT && (
    <LinkButton to={drawer.to("new")}>
      <PlusIcon data-icon="inline-start" />
      <Trans>Add rule</Trans>
    </LinkButton>
  )
  return (
    <SettingsPage
      part="automation"
      page="Rules"
      wide
      intro={
        <Trans>
          What happens to conversations on its own when they arrive or wait. Rules run in this order; owners and admins
          change them.
        </Trans>
      }
      actions={add}
    >
      <Loaded query={rules}>
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          const ids = rows.map((x) => x.id)
          return (
            <SettingCard label={t`Rules`}>
              {rows.length === 0 && (
                <ListEmpty
                  title={<Trans>No rules yet</Trans>}
                  text={<Trans>Rules label, assign, reply or call a webhook when a conversation changes.</Trans>}
                  action={add}
                />
              )}
              {rows.map((r) => {
                const { name } = r
                const stuck = !!authority.problem(r, replies)
                return (
                  <div key={r.id} className="y-li items-start p-4">
                    <span className="y-grow">
                      <Link
                        to={drawer.to(r.id)}
                        className={cn("y-t y-b6 hover:underline", !r.enabled && "y-q")}
                        dir="auto"
                      >
                        {name}
                      </Link>
                      <p className="y-s13 y-mt4">{summary(r)}</p>
                      <RunLine rule={r} />
                      {stuck && (
                        <Pill tone="warn" className="y-mt4">
                          <TriangleAlertIcon aria-hidden />
                          <Trans>Reply held</Trans>
                        </Pill>
                      )}
                    </span>
                    <Toggle
                      label={t`On: ${name}`}
                      checked={r.enabled}
                      disabled={toggle.isPending}
                      onChange={(enabled) => toggle.mutate({ id: r.id, enabled })}
                    />
                    <RowMenu
                      name={name}
                      actions={[
                        { label: t`Recent runs`, run: () => void navigate(`${LIST}/${r.id}#runs`) },
                        ...moves(ids, r.id, order.mutate, order.isPending),
                      ]}
                    />
                  </div>
                )
              })}
              {toggle.error || order.error ? (
                <div className="px-4 py-3">
                  <ErrorAlert error={toggle.error ?? order.error} />
                </div>
              ) : null}
            </SettingCard>
          )
        }}
      </Loaded>
      {(drawer.id === "new" ? count < LIMIT : !!open) && (
        <RuleDrawer key={drawer.id} rule={open ?? null} onClose={drawer.close} />
      )}
    </SettingsPage>
  )
}
