import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { PauseIcon, Trash2Icon, WebhookIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { ErrorLine } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyRow, EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { formatRelative } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { SettingsList } from "@/components/common/SettingsGroup"
import { Section } from "@/components/common/FormParts"
import { ProductTag } from "@/components/common/ProductTag"
import { EndpointStatus } from "@/features/settings/webhooks/parts"
import { useWebhooks } from "@/features/settings/webhooks/queries"
import { SignatureHint } from "@/features/settings/webhooks/SignatureHint"
import { WebhookForm, WebhookSecret, type CreatedEndpoint } from "@/features/settings/webhooks/WebhookForm"
import { useSelection } from "@/hooks/use-selection"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { api, unwrap, type WebhookEndpoint } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

function Dot({ e }: { e: WebhookEndpoint }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        !e.enabled ? (e.disabled_reason ? "bg-bad" : "bg-input") : e.failing_since ? "bg-warn" : "bg-ok"
      )}
    />
  )
}

function useLastDelivery(id: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.webhookDeliveries(ws, id, "all"), "last"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/webhooks/{webhookId}/deliveries", { params: { path: { webhookId: id }, query: { limit: 1 } } })
      ).then((r) => r.items[0]),
  })
}

function LastDelivery({ e }: { e: WebhookEndpoint }) {
  const { i18n } = useLingui()
  const last = useLastDelivery(e.id).data
  return (
    <span className="max-lg:hidden" data-testid="webhook-last">
      {last ? (
        <>
          <span className={last.state === "failed" ? "text-bad" : undefined}>{last.event_type}</span>
          {" · "}
          {formatRelative(last.created_at, i18n.locale)}
        </>
      ) : (
        <span className="text-faint">
          <Trans>No deliveries yet</Trans>
        </span>
      )}
    </span>
  )
}

export function WebhookTable() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const inboxes = useInboxes().data ?? []
  const list = useWebhooks(undefined)
  const rows = list.data ?? []
  const selection = useSelection(rows.map((e) => e.id))
  if (!canManage) return null
  const refresh = () => void qc.invalidateQueries({ queryKey: keys.webhooks(ws) })
  return (
    <>
      {list.isPending ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : rows.length === 0 ? (
        <EmptyView
          icon={<WebhookIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No endpoints yet</Trans>}
          text={<Trans>Add an address on your server and pick the events Yuva should tell it about.</Trans>}
          testId="webhooks-empty"
        />
      ) : (
        <section aria-label={t`Webhooks`} className="flex flex-col">
          <SelectAllRow selection={selection} total={rows.length} />
          <SettingsList>
            {rows.map((e) => {
              const inbox = e.inbox_id ? inboxes.find((i) => i.id === e.inbox_id) : undefined
              const count = e.events.length
              const status = !e.enabled ? (e.disabled_reason ? "disabled" : "off") : e.failing_since ? "failing" : "on"
              return (
                <ListRow
                  key={e.id}
                  to={`/settings/webhooks/${e.id}`}
                  rowId={e.id}
                  variant="two-line"
                  testId="webhook-row"
                  check={{
                    checked: selection.has(e.id),
                    selecting: selection.selecting,
                    name: e.url,
                    onToggle: (range) => selection.toggle(e.id, range),
                  }}
                  icon={<Dot e={e} />}
                  sender={
                    <span className="font-mono" dir="ltr" data-status={status}>
                      {e.url}
                    </span>
                  }
                  labels={
                    inbox ? (
                      <ProductTag name={inbox.name} color={inbox.branding.color} />
                    ) : (
                      <span className="text-caption text-muted-foreground">
                        <Trans>All products</Trans>
                      </span>
                    )
                  }
                  meta={<LastDelivery e={e} />}
                  title={
                    <span className="text-muted-foreground">
                      {e.description && <>{e.description} · </>}
                      {count === 1 ? <Trans>1 event</Trans> : <Trans>{count} events</Trans>}
                      {status === "disabled" && (
                        <span className="text-bad">
                          {" · "}
                          <Trans>Turned off by Yuva</Trans>
                        </span>
                      )}
                      {status === "failing" && (
                        <span className="text-warn">
                          {" · "}
                          <Trans>Failing</Trans>
                        </span>
                      )}
                    </span>
                  }
                  action={
                    <Button
                      size="bar"
                      variant="plain"
                      render={<Link to={`/settings/webhooks/${e.id}?tab=deliveries`} />}
                    >
                      <Trans>Deliveries</Trans>
                    </Button>
                  }
                />
              )
            })}
          </SettingsList>
        </section>
      )}
      <ErrorLine error={list.error} />
      <EachBulkBar
        selection={selection}
        name={(id) => rows.find((e) => e.id === id)?.url ?? id}
        placement="sticky"
        actions={[
          {
            key: "off",
            label: <Trans>Turn off</Trans>,
            title: t`Turn off the selected endpoints`,
            icon: <PauseIcon aria-hidden />,
            run: (id) =>
              unwrap(
                api.PATCH("/v1/webhooks/{webhookId}", { params: { path: { webhookId: id } }, body: { enabled: false } })
              ),
            after: refresh,
          },
          {
            key: "delete",
            label: <Trans>Delete</Trans>,
            title: t`Delete the selected endpoints`,
            icon: <Trash2Icon aria-hidden />,
            bad: true,
            deletes: true,
            confirm: {
              title: <Trans>Delete the selected endpoints?</Trans>,
              description: <Trans>Pending deliveries are dropped with them.</Trans>,
              confirm: <Trans>Delete</Trans>,
            },
            run: (id) => unwrap(api.DELETE("/v1/webhooks/{webhookId}", { params: { path: { webhookId: id } } })),
            after: refresh,
          },
        ]}
      />
      <SignatureHint />
    </>
  )
}

export function WebhookList({ inboxId }: { inboxId?: string }) {
  const { canManage } = useSession()
  const inboxes = useInboxes().data ?? []
  const list = useWebhooks(inboxId)
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<CreatedEndpoint | null>(null)
  if (!canManage) return null
  return (
    <Section
      title={inboxId ? <Trans>Webhooks</Trans> : <Trans>Endpoints</Trans>}
      description={
        inboxId ? (
          <Trans>Signed HTTP calls to your backend for this inbox's conversations, messages and feedback.</Trans>
        ) : (
          <Trans>
            Signed HTTP calls to your backend when conversations, messages, feedback or contacts change. Endpoints of
            the workspace receive every inbox; inbox endpoints only their inbox.
          </Trans>
        )
      }
      action={
        <Button
          variant="line"
          size="bar"
          disabled={adding}
          onClick={() => {
            setCreated(null)
            setAdding(true)
          }}
          data-testid="webhook-add"
        >
          <Trans>Add endpoint</Trans>
        </Button>
      }
    >
      {adding && (
        <WebhookForm
          lockedInbox={inboxId}
          onClose={() => setAdding(false)}
          onCreated={(e) => {
            setAdding(false)
            setCreated(e)
          }}
        />
      )}
      {created && <WebhookSecret created={created} onDone={() => setCreated(null)} />}
      {list.isPending ? (
        <SettingsList>
          <ListSkeleton rows={2} />
        </SettingsList>
      ) : (list.data ?? []).length === 0 ? (
        <EmptyRow>
          <Trans>No endpoints yet.</Trans>
        </EmptyRow>
      ) : (
        <SettingsList>
          {(list.data ?? []).map((e) => {
            const inbox = e.inbox_id ? inboxes.find((i) => i.id === e.inbox_id) : undefined
            const count = e.events.length
            return (
              <ListRow
                key={e.id}
                to={`/settings/webhooks/${e.id}`}
                rowId={e.id}
                variant="two-line"
                testId="webhook-row"
                sender={<span className="font-mono">{e.url}</span>}
                meta={<EndpointStatus e={e} />}
                title={
                  <span className="text-muted-foreground">
                    {e.description && <>{e.description} · </>}
                    {!inboxId && (
                      <>
                        {inbox ? inbox.name : <Trans>All inboxes</Trans>}
                        {" · "}
                      </>
                    )}
                    {count === 1 ? <Trans>1 event</Trans> : <Trans>{count} events</Trans>}
                  </span>
                }
              />
            )
          })}
        </SettingsList>
      )}
      <ErrorLine error={list.error} />
      <SignatureHint />
    </Section>
  )
}
