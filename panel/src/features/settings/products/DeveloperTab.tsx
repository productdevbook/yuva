import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { AttentionCard, ConfirmButton } from "@/components/SettingsBlocks"
import { CardBody, CardFoot, CardHeading, CardRow, SettingsCard } from "@/components/SettingsCard"
import { EndpointStatus } from "@/features/settings/connections/EndpointStatus"
import { useChange, useWebhooks } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { api, unwrap, type Inbox } from "@/lib/api"
import { formatDateTime, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

function Webhooks({ inbox }: { inbox: Inbox }) {
  const { i18n } = useLingui()
  const hooks = useWebhooks(inbox.id).data ?? []
  const failing = hooks.find((h) => h.enabled && h.failing_since)
  const name = inbox.name
  const url = failing?.url
  const since = failing?.failing_since && formatDateTime(failing.failing_since, i18n.locale)
  return (
    <>
      {since && (
        <AttentionCard
          tone="bad"
          title={<Trans>{url} is failing</Trans>}
          text={
            <Trans>Every attempt has failed since {since}; if it keeps failing, Yuva turns the endpoint off.</Trans>
          }
          note={<Trans>Waiting deliveries are retried in that time.</Trans>}
          action={
            <LinkButton variant="outline" size="sm" className="max-sm:h-10" to={`/settings/webhooks/${failing?.id}`}>
              <Trans>See deliveries</Trans>
            </LinkButton>
          }
        />
      )}
      <SettingsCard>
        <CardBody>
          <CardHeading
            title={<Trans>Webhooks for this product</Trans>}
            text={<Trans>Yuva sends what happens in {name} to these endpoints as signed POST requests.</Trans>}
          />
        </CardBody>
        {hooks.length === 0 && (
          <CardRow className="justify-center text-[13px] text-muted-foreground">
            <Trans>No endpoints yet.</Trans>
          </CardRow>
        )}
        {hooks.map((h) => (
          <Link key={h.id} to={`/settings/webhooks/${h.id}`} className="block hover:bg-muted/40">
            <CardRow>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium" dir="ltr">
                  {h.url}
                </span>
                <span className="truncate text-[13px] text-muted-foreground">
                  {h.inbox_id ? name : <Trans>All products</Trans>}
                  {h.description && ` · ${h.description}`}
                </span>
              </span>
              <EndpointStatus e={h} />
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </CardRow>
          </Link>
        ))}
        <CardFoot note={<Trans>Endpoints for all products receive what happens in {name} too.</Trans>}>
          <LinkButton variant="outline" size="sm" className="max-sm:h-10" to={`/settings/webhooks?inbox=${inbox.id}`}>
            <Trans>Manage</Trans>
          </LinkButton>
        </CardFoot>
      </SettingsCard>
    </>
  )
}

function IdentitySecret({ inbox }: { inbox: Inbox }) {
  const [secret, setSecret] = useState<string | null>(null)
  const rotate = useChange(() =>
    unwrap(api.POST("/v1/inboxes/{inboxId}/identity-secret", { params: { path: { inboxId: inbox.id } } }))
  )
  return (
    <SettingsCard>
      <CardBody>
        <CardHeading
          title={<Trans>Identity secret</Trans>}
          text={
            <Trans>
              Your backend signs identity tokens with this secret so Yuva knows which of your users is signed in. It is
              shown only when created or rotated.
            </Trans>
          }
        />
        <ErrorAlert error={rotate.error} />
      </CardBody>
      <CardFoot note={<Trans>Rotating it stops tokens signed with the current secret at once.</Trans>}>
        <ConfirmButton
          danger={false}
          title={<Trans>Rotate the identity secret?</Trans>}
          description={<Trans>Tokens signed with the current secret stop working at once.</Trans>}
          confirm={<Trans>Rotate</Trans>}
          run={() =>
            rotate.mutateAsync().then((r) => {
              setSecret(r.identity_secret)
              rotate.reset()
            })
          }
        >
          <Trans>Rotate secret…</Trans>
        </ConfirmButton>
      </CardFoot>
      {secret && (
        <SecretDialog
          title={<Trans>New identity secret</Trans>}
          description={<Trans>Copy it now and update your backend; it is not shown again.</Trans>}
          secret={secret}
          onClose={() => setSecret(null)}
        />
      )}
    </SettingsCard>
  )
}

function ApiKeys({ inbox }: { inbox: Inbox }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
  })
  const mine = (list.data ?? []).filter(
    (k) => !k.revoked_at && (!k.inbox_ids?.length || k.inbox_ids.includes(inbox.id))
  )
  const name = inbox.name
  return (
    <SettingsCard>
      <CardBody>
        <CardHeading
          title={<Trans>API keys</Trans>}
          text={
            <Trans>
              Keys that are not revoked and reach {name}: those given only to it and those for every product.
            </Trans>
          }
        />
      </CardBody>
      {list.data && mine.length === 0 && (
        <CardRow className="justify-center text-[13px] text-muted-foreground">
          <Trans>No API keys can reach this product yet.</Trans>
        </CardRow>
      )}
      {mine.map((k) => {
        const used = k.last_used_at && formatRelative(k.last_used_at, i18n.locale)
        return (
          <CardRow key={k.id}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium">{k.name}</span>
                <code className="shrink-0 text-xs text-muted-foreground">{k.prefix}…</code>
              </span>
              <span className="truncate text-[13px] text-muted-foreground">
                {k.inbox_ids?.length ? name : <Trans>All products</Trans>}
              </span>
            </span>
            <span className="shrink-0 text-[13px] text-muted-foreground">
              {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
            </span>
          </CardRow>
        )
      })}
      <CardFoot note={<Trans>Create and revoke keys on the API keys page.</Trans>}>
        <LinkButton variant="outline" size="sm" className="max-sm:h-10" to="/settings/api-keys">
          <Trans>API keys</Trans>
        </LinkButton>
      </CardFoot>
    </SettingsCard>
  )
}

export function DeveloperCards({ inbox }: { inbox: Inbox }) {
  if (inbox.mailbox) return null
  return (
    <>
      <Webhooks inbox={inbox} />
      <IdentitySecret inbox={inbox} />
      <ApiKeys inbox={inbox} />
    </>
  )
}
