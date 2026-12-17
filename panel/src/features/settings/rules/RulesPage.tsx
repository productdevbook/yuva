import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import {
  AttentionCard,
  Card,
  CardBody,
  CardFoot,
  CardHeading,
  CardRow,
  CardStack,
  SearchRows,
} from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SortRow, SortRows } from "@/components/SortRows"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/rules/queries"
import { LIMIT, useAutomationText } from "@/features/settings/rules/text"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type AutomationRule } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useCannedReplies, useInboxes } from "@/lib/workspace"
import { FailingCard, failing, RunFigures } from "@/features/settings/rules/RunFigures"

const LIST = "/settings/automation"

export function RulesPage() {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const text = useAutomationText()
  const moves = useMoveActions()
  const authority = useAuthorityCheck()
  const replies = useCannedReplies().data ?? []
  const inboxes = useInboxes().data ?? []
  const rules = useAutomationRules()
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
    <LinkButton to={`${LIST}/new`}>
      <PlusIcon data-icon="inline-start" />
      <Trans>New rule</Trans>
    </LinkButton>
  )
  return (
    <SettingsPage
      part="automation"
      meta={rules.data && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(count)}</Badge>}
      intro={<Trans>When a conversation changes, rules label, assign, reply, snooze or call a webhook.</Trans>}
      actions={add}
    >
      <Loaded query={rules}>
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          const ids = rows.map((x) => x.id)
          const held = rows.find((r) => authority.problem(r, replies))
          const problem = held && authority.problem(held, replies)
          const failed = failing(rows)[0]
          return (
            <CardStack>
              {held && problem && (
                <AttentionCard
                  title={<Trans>The reply of “{held.name}” is not going out</Trans>}
                  text={
                    problem.reply ? (
                      <Trans>
                        The saved reply “{problem.reply.title}” was last saved by an API key or an agent; it is held
                        until an owner or admin saves it.
                      </Trans>
                    ) : (
                      <Trans>
                        An API key or an agent saved this rule last; its reply is held until an owner or admin saves the
                        rule.
                      </Trans>
                    )
                  }
                  note={<Trans>Or let bots send in the API key settings.</Trans>}
                  action={
                    <LinkButton
                      variant="outline"
                      size="sm"
                      className="max-sm:h-10"
                      to={problem.reply ? "/settings/canned-replies" : `${LIST}/${held.id}`}
                    >
                      <Trans>Review the reply</Trans>
                    </LinkButton>
                  }
                />
              )}
              {failed && (
                <FailingCard
                  rule={failed}
                  action={
                    <LinkButton variant="outline" size="sm" className="max-sm:h-10" to={`${LIST}/${failed.id}#runs`}>
                      <Trans>See the log</Trans>
                    </LinkButton>
                  }
                />
              )}
              <Card bare>
                <CardBody>
                  <CardHeading
                    title={<Trans>Run order</Trans>}
                    text={
                      <Trans>
                        Rules run in this order, each at most once per trigger; what a rule changes never starts another
                        rule.
                      </Trans>
                    }
                  />
                </CardBody>
                {rows.length === 0 && (
                  <CardRow className="justify-center text-[13px] text-muted-foreground">
                    <Trans>Rules label, assign, reply or call a webhook when a conversation changes.</Trans>
                  </CardRow>
                )}
                <SortRows ids={ids} onOrder={order.mutate}>
                  <SearchRows items={rows} text={(r) => r.name} label={t`Search rules`}>
                    {(shown) =>
                      shown.map((r) => {
                        const n = rows.indexOf(r)
                        const { name } = r
                        const stuck = !!authority.problem(r, replies)
                        return (
                          <SortRow
                            key={r.id}
                            id={r.id}
                            ids={ids}
                            name={name}
                            onOrder={order.mutate}
                            disabled={order.isPending}
                          >
                            {(handle) => (
                              <CardRow className="gap-2 py-0 pe-2">
                                {handle}
                                <span className="w-5 shrink-0 text-end text-[13px] text-muted-foreground tabular-nums">
                                  {n + 1}
                                </span>
                                <Link
                                  to={`${LIST}/${r.id}`}
                                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2"
                                >
                                  <span className="flex min-w-0 flex-1 flex-col">
                                    <span
                                      className={cn("truncate font-medium", !r.enabled && "text-muted-foreground")}
                                      dir="auto"
                                    >
                                      {name}
                                    </span>
                                    <span className="truncate text-[13px] text-muted-foreground">{summary(r)}</span>
                                  </span>
                                  <RunFigures rule={r} />
                                  {stuck && (
                                    <Badge variant="outline" className="border-warn/40 text-warn">
                                      <TriangleAlertIcon />
                                      <Trans>Reply held</Trans>
                                    </Badge>
                                  )}
                                </Link>
                                <Switch
                                  aria-label={t`On: ${name}`}
                                  checked={r.enabled}
                                  disabled={toggle.isPending}
                                  onCheckedChange={(enabled) => toggle.mutate({ id: r.id, enabled })}
                                />
                                <RowMenu
                                  name={name}
                                  actions={[
                                    { label: t`Recent runs`, run: () => void navigate(`${LIST}/${r.id}#runs`) },
                                    ...moves(
                                      rows.map((x) => x.id),
                                      r.id,
                                      order.mutate,
                                      order.isPending
                                    ),
                                  ]}
                                />
                              </CardRow>
                            )}
                          </SortRow>
                        )
                      })
                    }
                  </SearchRows>
                </SortRows>
                {toggle.error || order.error ? (
                  <CardBody>
                    <ErrorAlert error={toggle.error ?? order.error} />
                  </CardBody>
                ) : null}
                <CardFoot
                  note={
                    <Trans>
                      Drag a row by its handle, or use its menu; the switch turns a rule on or off at once. At most 100.
                    </Trans>
                  }
                />
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
