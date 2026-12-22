import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { keepWebhookSecret } from "@/features/settings/connections/createdKey"
import { EndpointStatus } from "@/features/settings/connections/EndpointStatus"
import { UrlFields, webhookBody, webhookDraft, webhookReady } from "@/features/settings/connections/WebhookFields"
import { WebhookEvents } from "@/features/settings/connections/WebhookEvents"
import { urlProblem } from "@/features/settings/connections/webhookQueries"
import { Card, SearchRows, CardRow, SaveCard } from "@/components/SettingsCard"
import { idempotencyKey } from "@/features/settings/idempotency"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useWebhooks } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { api, unwrap, type WebhookEndpoint } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const ALL = "all"

function NewWebhook({ inbox, onClose }: { inbox: string; onClose: () => void }) {
  useReturnFocus()
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const [draft, setDraft] = useState(webhookDraft)
  const [scope, setScope] = useState(inbox || ALL)
  const [key] = useState(newId)
  const create = useChange(() => {
    const body = { ...webhookBody(draft), enabled: true, ...(scope === ALL ? {} : { inbox_id: scope }) }
    return unwrap(
      api.POST("/v1/webhooks", {
        body,
        params: { header: { "Idempotency-Key": idempotencyKey(key, "webhook", body) } },
      })
    )
  }, keys.webhooks(ws))
  return (
    <SaveCard
      title={<Trans>New endpoint</Trans>}
      text={<Trans>Yuva sends a signed POST request with a JSON body for every event you choose.</Trans>}
      note={<Trans>The product cannot be changed later. The signing secret is shown once.</Trans>}
      submit={<Trans>Add endpoint</Trans>}
      changed
      ready={webhookReady(draft)}
      saving={create.isPending}
      error={urlProblem(create.error) ? null : create.error}
      onCancel={onClose}
      onSave={() =>
        create.mutate(undefined, {
          onSuccess: (r) => {
            keepWebhookSecret({ id: r.endpoint.id, secret: r.secret })
            void navigate(`/settings/webhooks/${r.endpoint.id}`)
          },
        })
      }
    >
      <UrlFields
        autoFocus
        draft={draft}
        error={create.error}
        onChange={(next) => {
          create.reset()
          setDraft(next)
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="webhook-scope" className="text-[13px] font-medium">
          <Trans>Product</Trans>
        </label>
        <div className="max-w-[400px]">
          <PickSelect
            id="webhook-scope"
            value={scope}
            options={[[ALL, t`All products`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
            onChange={setScope}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-medium">
          <Trans>Events</Trans>
        </span>
        <WebhookEvents
          value={draft.events}
          notes={draft.notes}
          onChange={(events) => setDraft({ ...draft, events })}
          onNotes={(notes) => setDraft({ ...draft, notes })}
        />
      </div>
    </SaveCard>
  )
}

function Failing({ e }: { e: WebhookEndpoint }) {
  const { i18n } = useLingui()
  const host = (() => {
    try {
      const u = new URL(e.url)
      return u.host + u.pathname
    } catch {
      return e.url
    }
  })()
  const since = formatDateTime(e.failing_since ?? "", i18n.locale)
  return (
    <Card
      tone="danger"
      icon={<CircleAlertIcon />}
      title={<Trans>{host} is failing</Trans>}
      text={
        <Trans>Every attempt has failed since {since}; after 24 hours of failures Yuva turns the endpoint off.</Trans>
      }
      foot={
        <>
          <p className="text-muted-foreground">
            <Trans>Pending deliveries are retried in the meantime.</Trans>
          </p>
          <LinkButton to={`/settings/webhooks/${e.id}#deliveries`} variant="outline" size="sm">
            <Trans>See deliveries</Trans>
          </LinkButton>
        </>
      }
    />
  )
}

export function WebhooksPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const inboxes = useInboxes().data ?? []
  const inbox = params.get("inbox") ?? ""
  const list = useWebhooks(inbox || undefined, canManage)
  const count = list.data?.length ?? 0
  const adding = params.has("new")
  return (
    <SettingsPage
      part="webhooks"
      intro={
        <Trans>Yuva sends a signed POST request with a JSON body to your server for every event you choose.</Trans>
      }
      meta={count > 0 && <Badge variant="outline">{count}</Badge>}
      actions={
        <Button onClick={() => set({ new: "1" })}>
          <PlusIcon data-icon="inline-start" />
          <Trans>Add endpoint</Trans>
        </Button>
      }
    >
      {adding && <NewWebhook inbox={inbox} onClose={() => set({ new: "" })} />}
      <Loaded query={list} empty={!adding && <Trans>No webhook endpoints yet.</Trans>}>
        {(rows) =>
          rows.length > 0 && (
            <>
              {rows
                .filter((e) => e.enabled && e.failing_since)
                .map((e) => (
                  <Failing key={e.id} e={e} />
                ))}
              <Card
                rows={
                  <div role="list" aria-label={t`Webhooks`}>
                    <SearchRows items={rows} text={(e) => `${e.url} ${e.description}`} label={t`Search endpoints`}>
                      {(shown) =>
                        shown.map((e) => (
                          <CardRow
                            key={e.id}
                            to={`/settings/webhooks/${e.id}`}
                            title={<bdi>{e.url}</bdi>}
                            text={
                              <>
                                {[inboxes.find((i) => i.id === e.inbox_id)?.name ?? t`All products`, e.description]
                                  .filter(Boolean)
                                  .join(" · ")}
                                {!e.enabled && e.disabled_reason && (
                                  <span className="block wrap-anywhere" dir="auto">
                                    {e.disabled_reason}
                                  </span>
                                )}
                              </>
                            }
                            end={<EndpointStatus e={e} />}
                          />
                        ))
                      }
                    </SearchRows>
                  </div>
                }
                foot={
                  <p>
                    <Trans>
                      Yuva turns off an endpoint that failed every attempt for 24 hours or answered 410 Gone; you turn
                      it on again.
                    </Trans>
                  </p>
                }
              />
            </>
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
