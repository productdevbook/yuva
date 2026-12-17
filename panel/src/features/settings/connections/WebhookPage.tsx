import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, WebhookIcon } from "lucide-react"
import { Fragment, useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { CopyText } from "@/components/CopyText"
import { Button } from "@/components/ui/button"
import { keepWebhookSecret, newWebhookSecret } from "@/features/settings/connections/createdKey"
import { Deliveries } from "@/features/settings/connections/Deliveries"
import { EndpointStatus } from "@/features/settings/connections/EndpointStatus"
import { UrlFields, webhookBody, webhookDraft, webhookReady } from "@/features/settings/connections/WebhookFields"
import { WebhookEvents } from "@/features/settings/connections/WebhookEvents"
import { urlProblem, useWebhook } from "@/features/settings/connections/webhookQueries"
import { Card, DangerCard, SaveCard } from "@/components/SettingsCard"
import { CheckLine, KeyValues } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useReplace } from "@/hooks/use-replace"
import { api, unwrap, type WebhookEndpoint } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate, formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const STANDARD_WEBHOOKS = "https://www.standardwebhooks.com"

type Body = Partial<ReturnType<typeof webhookBody>> & { enabled?: boolean }

function useSave(e: WebhookEndpoint) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: Body) => unwrap(api.PATCH("/v1/webhooks/{webhookId}", { params: { path: { webhookId: e.id } }, body })),
    keys.webhooks(ws)
  )
}

function Trouble({ e }: { e: WebhookEndpoint }) {
  const { i18n } = useLingui()
  const disabledAt = e.disabled_at ? formatDateTime(e.disabled_at, i18n.locale) : ""
  const failingSince = e.failing_since ? formatDateTime(e.failing_since, i18n.locale) : ""
  const off = !e.enabled && !!e.disabled_reason
  if (!off && (!e.enabled || !failingSince)) return null
  return (
    <Card
      tone="danger"
      icon={<CircleAlertIcon />}
      title={
        off ? (
          disabledAt ? (
            <Trans>Yuva turned this endpoint off on {disabledAt}</Trans>
          ) : (
            <Trans>Yuva turned this endpoint off</Trans>
          )
        ) : (
          <Trans>Every attempt is failing</Trans>
        )
      }
      text={
        off ? (
          e.disabled_reason
        ) : (
          <Trans>
            Every attempt has failed since {failingSince}; if it is not fixed, Yuva turns the endpoint off after 24
            hours.
          </Trans>
        )
      }
      foot={
        <>
          <p className="text-muted-foreground">
            {off ? (
              <Trans>Turn sending on again below once the server answers.</Trans>
            ) : (
              <Trans>Pending deliveries are retried on their own in the meantime.</Trans>
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => document.getElementById("deliveries")?.scrollIntoView({ behavior: "smooth" })}
          >
            <Trans>Go to deliveries</Trans>
          </Button>
        </>
      }
    />
  )
}

function Sending({ e }: { e: WebhookEndpoint }) {
  const save = useSave(e)
  const [on, setOn] = useState(e.enabled)
  return (
    <SaveCard
      title={<Trans>Sending</Trans>}
      note={<Trans>If Yuva turns the endpoint off, you turn it on again here.</Trans>}
      changed={on !== e.enabled}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ enabled: on })}
    >
      <CheckLine
        id="webhook-enabled"
        title={<Trans>Send events</Trans>}
        hint={<Trans>While off, no deliveries are made.</Trans>}
        checked={on}
        onChange={setOn}
      />
    </SaveCard>
  )
}

function Address({ e }: { e: WebhookEndpoint }) {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const save = useSave(e)
  const [draft, setDraft] = useState(() => webhookDraft(e))
  const product = inboxes.find((i) => i.id === e.inbox_id)?.name ?? t`All products`
  return (
    <SaveCard
      title={<Trans>Endpoint</Trans>}
      note={<Trans>The product cannot be changed. Address up to 2,000 characters, description up to 200.</Trans>}
      changed={draft.url.trim() !== e.url || draft.description.trim() !== e.description}
      ready={webhookReady(draft)}
      saving={save.isPending}
      error={urlProblem(save.error) ? null : save.error}
      onSave={() => save.mutate({ url: draft.url.trim(), description: draft.description.trim() })}
    >
      <UrlFields
        draft={draft}
        error={save.error}
        onChange={(next) => {
          save.reset()
          setDraft(next)
        }}
      />
      <KeyValues
        rows={[
          [
            t`Product`,
            e.inbox_id ? (
              <Fragment key="p">
                <Trans>{product}: receives only this product’s events</Trans>
              </Fragment>
            ) : (
              <Fragment key="p">
                <Trans>All products</Trans>
              </Fragment>
            ),
          ],
        ]}
      />
    </SaveCard>
  )
}

function Events({ e }: { e: WebhookEndpoint }) {
  const save = useSave(e)
  const [draft, setDraft] = useState(() => webhookDraft(e))
  const before = webhookBody(webhookDraft(e))
  const after = webhookBody(draft)
  return (
    <SaveCard
      title={<Trans>Events</Trans>}
      text={<Trans>The events you choose are sent to this address as they happen.</Trans>}
      changed={
        after.include_notes !== before.include_notes ||
        after.events.length !== before.events.length ||
        after.events.some((x) => !before.events.includes(x))
      }
      ready={draft.events.length > 0}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ events: after.events, include_notes: after.include_notes })}
    >
      <WebhookEvents
        value={draft.events}
        notes={draft.notes}
        onChange={(events) => setDraft({ ...draft, events })}
        onNotes={(notes) => setDraft({ ...draft, notes })}
      />
    </SaveCard>
  )
}

function Secret({ e }: { e: WebhookEndpoint }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const [secret, setSecret] = useState(() => newWebhookSecret(e.id))
  const rotate = useChange(
    () => unwrap(api.POST("/v1/webhooks/{webhookId}/secret", { params: { path: { webhookId: e.id } } })),
    keys.webhooks(ws)
  )
  const oldUntil =
    e.secret_rotated_at &&
    formatDateTime(new Date(new Date(e.secret_rotated_at).getTime() + 24 * 3600_000).toISOString(), i18n.locale)
  return (
    <Card
      tone={secret ? "warn" : undefined}
      title={<Trans>Signing secret</Trans>}
      text={
        <Trans>
          Verify every request before trusting it: the webhook-signature header follows the{" "}
          <a href={STANDARD_WEBHOOKS} target="_blank" rel="noreferrer" className="font-medium text-primary">
            Standard Webhooks
          </a>{" "}
          specification.
        </Trans>
      }
      foot={
        <>
          <p>
            {secret ? (
              <Trans>Shown only now; copy it to your receiver before you leave this page.</Trans>
            ) : oldUntil ? (
              <Trans>The previous secret also signs until {oldUntil}.</Trans>
            ) : (
              <Trans>A new secret is shown once; the old one keeps signing for 24 hours so no event is lost.</Trans>
            )}
          </p>
          {secret ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                keepWebhookSecret(null)
                setSecret("")
              }}
            >
              <Trans>Done</Trans>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={rotate.isPending}
              onClick={() =>
                confirm({
                  title: <Trans>Rotate the signing secret?</Trans>,
                  description: (
                    <Trans>
                      You get a new secret once. For 24 hours every delivery carries two signatures, one with the new
                      and one with the old secret, so you can update your receiver without losing events.
                    </Trans>
                  ),
                  confirm: <Trans>Rotate</Trans>,
                  run: () => rotate.mutate(undefined, { onSuccess: (r) => setSecret(r.secret) }),
                })
              }
            >
              <Trans>Rotate secret…</Trans>
            </Button>
          )}
        </>
      }
    >
      {secret && <CopyText value={secret} />}
      {rotate.error && (
        <p role="alert" className="text-[13px] text-destructive">
          <Trans>Could not rotate the secret. Try again.</Trans>
        </p>
      )}
      {dialog}
    </Card>
  )
}

function useRemove(webhookId: string) {
  const replace = useReplace()
  const [confirm, dialog] = useConfirm()
  const remove = useChange(() => unwrap(api.DELETE("/v1/webhooks/{webhookId}", { params: { path: { webhookId } } })))
  const ask = () =>
    confirm({
      title: <Trans>Remove this endpoint?</Trans>,
      description: <Trans>Yuva stops sending to this address; pending deliveries are dropped with it.</Trans>,
      confirm: <Trans>Remove</Trans>,
      run: () => remove.mutate(undefined, { onSuccess: () => replace("/settings/webhooks") }),
    })
  return [ask, dialog] as const
}

function Endpoint({ e, ask }: { e: WebhookEndpoint; ask: () => void }) {
  return (
    <>
      <Trouble e={e} />
      <Sending key={String(e.enabled)} e={e} />
      <Address key={`${e.url}|${e.description}`} e={e} />
      <Events key={`${e.events.join()}|${e.include_notes}`} e={e} />
      <Secret e={e} />
      <Deliveries endpoint={e} />
      <DangerCard
        title={<Trans>Remove endpoint</Trans>}
        text={<Trans>Yuva stops sending to this address; pending deliveries are dropped with it.</Trans>}
        note={<Trans>This cannot be undone.</Trans>}
        action={
          <Button variant="destructive" size="sm" onClick={ask}>
            <Trans>Remove endpoint…</Trans>
          </Button>
        }
      />
    </>
  )
}

export function WebhookPage() {
  const { t, i18n } = useLingui()
  const { webhookId } = useRoute("settings-webhooks-webhookId").params
  const endpoint = useWebhook(webhookId)
  const [ask, dialog] = useRemove(webhookId)
  const inboxes = useInboxes().data ?? []
  const e = endpoint.data
  const product = e && (inboxes.find((i) => i.id === e.inbox_id)?.name ?? t`All products`)
  const added = e && formatDate(e.created_at, i18n.locale)
  return (
    <SettingsPage
      part="webhooks"
      back={{ label: <Trans>Webhooks</Trans>, to: "/settings/webhooks" }}
      title={e?.url ?? <Trans>Webhook endpoint</Trans>}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
          <WebhookIcon className="size-4" />
        </span>
      }
      intro={
        e && (
          <>
            {[product, e.description].filter(Boolean).join(" · ")} · <Trans>added {added}</Trans>
          </>
        )
      }
      meta={e && <EndpointStatus e={e} />}
      menu={e ? [{ label: <Trans>Remove endpoint…</Trans>, danger: true, onSelect: ask }] : undefined}
    >
      <Loaded query={endpoint}>{(x) => <Endpoint key={x.id} e={x} ask={ask} />}</Loaded>
      {dialog}
    </SettingsPage>
  )
}
