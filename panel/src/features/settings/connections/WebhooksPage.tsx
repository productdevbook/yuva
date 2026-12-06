import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { LinkForm } from "@/features/linking/LinkForm"
import { EndpointStatus } from "@/features/settings/connections/EndpointStatus"
import { WebhookFields, webhookBody, webhookDraft, webhookReady } from "@/features/settings/connections/WebhookFields"
import { urlProblem } from "@/features/settings/connections/webhookQueries"
import { idempotencyKey } from "@/features/settings/idempotency"
import { PickField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange, useWebhooks } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const ALL = "all"

function NewWebhook({
  inbox,
  onClose,
  onCreated,
}: {
  inbox: string
  onClose: () => void
  onCreated: (made: { id: string; secret: string }) => void
}) {
  const { t } = useLingui()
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
    <LinkForm
      title={<Trans>New webhook endpoint</Trans>}
      description={<Trans>Yuva sends a signed POST request with a JSON body for every event you pick.</Trans>}
      submit={<Trans>Add endpoint</Trans>}
      busy={create.isPending}
      ready={webhookReady(draft)}
      error={urlProblem(create.error) ? null : create.error}
      onSubmit={() =>
        create.mutate(undefined, { onSuccess: (r) => onCreated({ id: r.endpoint.id, secret: r.secret }) })
      }
      onClose={onClose}
    >
      <WebhookFields
        draft={draft}
        error={create.error}
        onChange={(next) => {
          create.reset()
          setDraft(next)
        }}
      />
      <PickField
        id="webhook-scope"
        label={<Trans>Product</Trans>}
        hint={<Trans>The product cannot be changed later.</Trans>}
        value={scope}
        options={[[ALL, t`All products`], ...inboxes.map((i) => [i.id, i.name] as const)]}
        onChange={setScope}
      />
    </LinkForm>
  )
}

export function WebhooksPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws, canManage } = useSession()
  const { params, set } = useAddress()
  const inboxes = useInboxes().data ?? []
  const inbox = params.get("inbox") ?? ""
  const list = useWebhooks(inbox || undefined, canManage)
  const [made, setMade] = useState<{ id: string; secret: string } | null>(null)
  const remove = useChange(
    (webhookId: string) => unwrap(api.DELETE("/v1/webhooks/{webhookId}", { params: { path: { webhookId } } })),
    keys.webhooks(ws)
  )
  const add = (
    <Button onClick={() => set({ new: "1" })}>
      <Trans>Add endpoint</Trans>
    </Button>
  )
  return (
    <SettingsPage part="webhooks" list actions={!!list.data?.length && add}>
      <Loaded
        query={list}
        empty={<Trans>Yuva sends a signed POST request with a JSON body for every event you pick.</Trans>}
        action={add}
      >
        {(rows) => (
          <SelectList
            label={t`Webhooks`}
            onOpen={(id) => void navigate(`/settings/webhooks/${id}`)}
            rows={rows.map((e) => ({
              id: e.id,
              name: e.url,
              text: [inboxes.find((i) => i.id === e.inbox_id)?.name ?? t`All products`, e.description]
                .filter(Boolean)
                .join(" · "),
              end: <EndpointStatus e={e} />,
            }))}
            remove={{ description: <Trans>Pending deliveries are dropped with it.</Trans>, run: remove.mutateAsync }}
          />
        )}
      </Loaded>
      {canManage && params.has("new") && (
        <NewWebhook
          inbox={inbox}
          onClose={() => set({ new: "" })}
          onCreated={(next) => {
            set({ new: "" })
            setMade(next)
          }}
        />
      )}
      {made && (
        <SecretDialog
          title={<Trans>Signing secret</Trans>}
          description={<Trans>Shown only now. Copy it and store it with your receiver.</Trans>}
          secret={made.secret}
          onClose={() => void navigate(`/settings/webhooks/${made.id}`)}
        />
      )}
    </SettingsPage>
  )
}
