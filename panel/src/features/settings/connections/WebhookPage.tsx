import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Deliveries } from "@/features/settings/connections/Deliveries"
import { EndpointStatus } from "@/features/settings/connections/EndpointStatus"
import { WebhookFields, webhookBody, webhookDraft, webhookReady } from "@/features/settings/connections/WebhookFields"
import { urlProblem, useWebhook } from "@/features/settings/connections/webhookQueries"
import { SwitchField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type WebhookEndpoint } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { useInboxes } from "@/lib/workspace"

const STANDARD_WEBHOOKS = "https://www.standardwebhooks.com"

function Trouble({ e }: { e: WebhookEndpoint }) {
  const { i18n } = useLingui()
  const disabledAt = e.disabled_at ? formatDateTime(e.disabled_at, i18n.locale) : ""
  const failingSince = e.failing_since ? formatDateTime(e.failing_since, i18n.locale) : ""
  if (!e.enabled && e.disabled_reason)
    return (
      <Alert variant="destructive">
        <AlertTitle>
          {disabledAt ? (
            <Trans>Yuva turned this endpoint off on {disabledAt}.</Trans>
          ) : (
            <Trans>Yuva turned this endpoint off.</Trans>
          )}
        </AlertTitle>
        <AlertDescription>{e.disabled_reason}</AlertDescription>
      </Alert>
    )
  if (!e.enabled || !failingSince) return null
  return (
    <Alert>
      <AlertDescription>
        <Trans>
          Every attempt has failed since {failingSince}. After 24 hours of failures Yuva turns the endpoint off.
        </Trans>
      </AlertDescription>
    </Alert>
  )
}

function Endpoint({ e }: { e: WebhookEndpoint }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const [confirm, dialog] = useConfirm()
  const [draft, setDraft] = useState(() => webhookDraft(e))
  const [secret, setSecret] = useState("")
  const params = { path: { webhookId: e.id } }
  const save = useChange(
    (body: Partial<ReturnType<typeof webhookBody>> & { enabled?: boolean }) =>
      unwrap(api.PATCH("/v1/webhooks/{webhookId}", { params, body })),
    keys.webhooks(ws)
  )
  const rotate = useChange(() => unwrap(api.POST("/v1/webhooks/{webhookId}/secret", { params })), keys.webhooks(ws))
  const remove = useChange(() => unwrap(api.DELETE("/v1/webhooks/{webhookId}", { params })))
  const oldUntil =
    e.secret_rotated_at &&
    formatDateTime(new Date(new Date(e.secret_rotated_at).getTime() + 24 * 3600_000).toISOString(), i18n.locale)
  const product = inboxes.find((i) => i.id === e.inbox_id)?.name ?? t`All products`
  return (
    <>
      <Trouble e={e} />
      <SwitchField
        id="webhook-enabled"
        label={<Trans>Send events</Trans>}
        hint={<Trans>While off, no deliveries are made.</Trans>}
        checked={e.enabled}
        disabled={save.isPending}
        onChange={(enabled) => save.mutate({ enabled })}
      />
      <SaveForm
        changed={JSON.stringify(webhookBody(draft)) !== JSON.stringify(webhookBody(webhookDraft(e)))}
        ready={webhookReady(draft)}
        saving={save.isPending}
        error={urlProblem(save.error) ? null : save.error}
        onSave={() => save.mutate(webhookBody(draft), { onSuccess: () => toast(t`Saved`) })}
      >
        <WebhookFields
          draft={draft}
          error={save.error}
          onChange={(next) => {
            save.reset()
            setDraft(next)
          }}
        />
      </SaveForm>
      <p className="text-sm text-muted-foreground">
        <Trans>Receives the events of: {product}</Trans>
      </p>
      <Deliveries endpoint={e} />
      <SettingsPart
        title={<Trans>Signing secret</Trans>}
        text={
          <Trans>
            Verify every request before trusting it: the webhook-signature header follows the{" "}
            <a href={STANDARD_WEBHOOKS} target="_blank" rel="noreferrer" className="underline">
              Standard Webhooks
            </a>{" "}
            specification.
          </Trans>
        }
      >
        {oldUntil && (
          <p className="text-sm text-muted-foreground">
            <Trans>The previous secret also signs until {oldUntil}.</Trans>
          </p>
        )}
        <Button
          variant="outline"
          className="self-start"
          disabled={rotate.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Rotate the signing secret?</Trans>,
              description: (
                <Trans>
                  You get a new secret once. For 24 hours every delivery carries two signatures, one with the new and
                  one with the old secret, so you can update your receiver without losing events.
                </Trans>
              ),
              confirm: <Trans>Rotate</Trans>,
              run: () => rotate.mutate(undefined, { onSuccess: (r) => setSecret(r.secret) }),
            })
          }
        >
          <Trans>Rotate secret</Trans>
        </Button>
        <ErrorAlert error={rotate.error} />
      </SettingsPart>
      <SettingsPart title={<Trans>Remove</Trans>} text={<Trans>Pending deliveries are dropped with it.</Trans>}>
        <Button
          variant="destructive"
          className="self-start"
          disabled={remove.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Remove this endpoint?</Trans>,
              description: <Trans>Pending deliveries are dropped with it.</Trans>,
              confirm: <Trans>Remove</Trans>,
              run: () =>
                remove.mutate(undefined, { onSuccess: () => navigate("/settings/webhooks", { replace: true }) }),
            })
          }
        >
          <Trans>Remove endpoint</Trans>
        </Button>
        <ErrorAlert error={remove.error} />
      </SettingsPart>
      {secret && (
        <SecretDialog
          title={<Trans>New signing secret</Trans>}
          description={
            <Trans>
              Copy it now and update your receiver; the old secret keeps signing for 24 hours. It is not shown again.
            </Trans>
          }
          secret={secret}
          onClose={() => setSecret("")}
        />
      )}
      {dialog}
    </>
  )
}

export function WebhookPage() {
  const { webhookId = "" } = useParams()
  const endpoint = useWebhook(webhookId)
  return (
    <SettingsPage
      part="webhooks"
      back={{ label: <Trans>Webhooks</Trans>, to: "/settings/webhooks" }}
      title={endpoint.data?.url ?? <Trans>Webhook endpoint</Trans>}
      actions={endpoint.data && <EndpointStatus e={endpoint.data} />}
    >
      <Loaded query={endpoint}>{(e) => <Endpoint key={e.id} e={e} />}</Loaded>
    </SettingsPage>
  )
}
