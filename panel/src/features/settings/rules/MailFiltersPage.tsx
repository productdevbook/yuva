import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { Card, CardBody, CardFoot, CardHeading, CardRow, CardStack } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SortRow, SortRows } from "@/components/SortRows"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { FilterEditor } from "@/features/settings/rules/FilterEditor"
import { isPersonal, useFilterInboxes } from "@/features/settings/rules/mail"
import { useAutomationRules } from "@/features/settings/rules/queries"
import { RunsCard } from "@/features/settings/rules/RunsCard"
import { LIMIT, useAutomationText } from "@/features/settings/rules/text"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { api, unwrap, type AutomationRule, type Inbox } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"
import { FailingCard, failing, RunFigures } from "@/features/settings/rules/RunFigures"

const byPosition = (a: AutomationRule, b: AutomationRule) => a.position - b.position

function useOrder(inbox: Inbox) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const personal = isPersonal(inbox)
  const everyone = useAutomationRules(undefined, !personal).data ?? []
  return useMutation({
    mutationFn: (ids: string[]) => {
      const queue = [...ids]
      const all = everyone.toSorted(byPosition).map((r) => (ids.includes(r.id) ? (queue.shift() ?? r.id) : r.id))
      return unwrap(api.PUT("/v1/automation-rules/order", { body: { ids: personal ? ids : all } }))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.automationRules(ws) }),
  })
}

function Filters({ inbox, inboxes }: { inbox: Inbox; inboxes: Inbox[] }) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const text = useAutomationText()
  const moves = useMoveActions()
  const { workspaceId: ws } = useSession()
  const { params, set } = useAddress()
  const messageId = params.get("message") ?? ""
  const suggestion = useQuery({
    queryKey: ["ws", ws, "filter-suggestion", messageId],
    queryFn: () => unwrap(api.GET("/v1/messages/{messageId}/filter-suggestion", { params: { path: { messageId } } })),
    enabled: !!messageId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const rules = useAutomationRules(inbox.id)
  const order = useOrder(inbox)
  const [editing, setEditing] = useState<string | null>(null)
  const [logging, setLogging] = useState<AutomationRule | null>(null)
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
  const back = () => void navigate(`/inbox?product=${inbox.id}`)
  useHotkeys({ Escape: () => editing === null && !messageId && back() })
  const rows = (rules.data ?? []).filter((r) => r.trigger === "mail_received").toSorted(byPosition)
  const adding = editing === "new" || (!!messageId && !!suggestion.data && editing === null)
  const closeNew = () => {
    setEditing(null)
    if (messageId) set({ message: "" })
  }
  const add = rows.length < LIMIT && (
    <Button onClick={() => setEditing("new")}>
      <PlusIcon data-icon="inline-start" />
      <Trans>New filter</Trans>
    </Button>
  )
  const ids = rows.map((x) => x.id)
  const summary = (r: AutomationRule) => r.actions.map((a) => text.action[a.type]).join(", ")
  const logName = logging?.name ?? ""
  const failed = failing(rows)[0]
  return (
    <Page
      title={<Trans>Filters</Trans>}
      note={rules.data && new Intl.NumberFormat(i18n.locale).format(rows.length)}
      back={<BackButton onClick={back}>{inbox.name}</BackButton>}
      meta={
        <Trans>
          A filter looks at every mail that arrives here and stars, archives, trashes, labels or hands it on.
        </Trans>
      }
      actions={add}
    >
      <CardStack>
        {inboxes.length > 1 && (
          <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch">
            <span className="text-sm text-muted-foreground">
              <Trans>Inbox</Trans>
            </span>
            <div className="sm:w-64">
              <PickSelect
                label={t`Inbox`}
                value={inbox.id}
                options={inboxes.map((i) => [i.id, i.name] as [string, string])}
                onChange={(id) => void navigate(`/mail/${id}/filters`)}
              />
            </div>
          </div>
        )}
        <ErrorAlert error={messageId && suggestion.error} />
        {failed && (
          <FailingCard
            mail
            rule={failed}
            action={
              <>
                <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setLogging(failed)}>
                  <Trans>See the log</Trans>
                </Button>
                <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setEditing(failed.id)}>
                  <Trans>Fix the filter</Trans>
                </Button>
              </>
            }
          />
        )}
        <Card bare>
          <CardBody>
            <CardHeading
              title={<Trans>Run order</Trans>}
              text={<Trans>Filters run in this order; what one filter changes never starts another.</Trans>}
            />
          </CardBody>
          <Loaded query={rules}>
            {() => (
              <>
                {rows.length === 0 && !adding && (
                  <CardRow className="justify-center text-[13px] text-muted-foreground">
                    <Trans>Filters star, archive, trash, label or hand over mail as it arrives.</Trans>
                  </CardRow>
                )}
                <SortRows ids={ids} onOrder={order.mutate}>
                  {rows.map((r, n) => {
                    const { name } = r
                    if (editing === r.id)
                      return <FilterEditor key={r.id} inbox={inbox} rule={r} onClose={() => setEditing(null)} />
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
                            <button
                              type="button"
                              className="flex min-h-12 min-w-0 flex-1 flex-col justify-center py-2 text-start"
                              onClick={() => setEditing(r.id)}
                            >
                              <span
                                className={cn("truncate font-medium", !r.enabled && "text-muted-foreground")}
                                dir="auto"
                              >
                                {name}
                              </span>
                              <span className="truncate text-[13px] text-muted-foreground">{summary(r)}</span>
                            </button>
                            <RunFigures rule={r} />
                            <Switch
                              aria-label={t`On: ${name}`}
                              checked={r.enabled}
                              disabled={toggle.isPending}
                              onCheckedChange={(enabled) => toggle.mutate({ id: r.id, enabled })}
                            />
                            <RowMenu
                              name={name}
                              actions={[
                                { label: t`Edit`, run: () => setEditing(r.id) },
                                { label: t`Log`, run: () => setLogging(r) },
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
                  })}
                </SortRows>
                {adding && (
                  <FilterEditor
                    key={messageId || "new"}
                    inbox={inbox}
                    prefill={editing === "new" ? undefined : suggestion.data}
                    onClose={closeNew}
                  />
                )}
              </>
            )}
          </Loaded>
          {toggle.error || order.error ? (
            <CardBody>
              <ErrorAlert error={toggle.error ?? order.error} />
            </CardBody>
          ) : null}
          <CardFoot
            note={
              <Trans>
                Drag a filter by its handle, or use its menu; the switch turns it on or off at once. At most 100
                filters.
              </Trans>
            }
          />
        </Card>
        {logging && <RunsCard key={logging.id} ruleId={logging.id} title={<Trans>Log of {logName}</Trans>} />}
      </CardStack>
    </Page>
  )
}

export function MailFiltersPage() {
  const { box } = useRoute("mail-box-filters").params
  const loading = useInboxes().isPending
  const inboxes = useFilterInboxes()
  const inbox = inboxes.find((i) => i.id === box)
  if (loading) return null
  return inbox ? <Filters key={inbox.id} inbox={inbox} inboxes={inboxes} /> : <Navigate to="/inbox" replace />
}
