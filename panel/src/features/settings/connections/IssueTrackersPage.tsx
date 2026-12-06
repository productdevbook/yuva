import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import {
  ConnectDialog,
  NAMES,
  secretBox,
  TargetField,
  type Reveal,
} from "@/features/settings/connections/ConnectTracker"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type IssueIntegration, type IssueIntegrationUpdate } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Tracker({ i, onSecret }: { i: IssueIntegration; onSecret: (r: Reveal) => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const [target, setTarget] = useState(i.default_target ?? "")
  const [token, setToken] = useState("")
  const [secret, setSecret] = useState("")
  const github = i.provider === "github"
  const name = i.name
  const params = { path: { integrationId: i.id } }
  const save = useChange(
    (body: IssueIntegrationUpdate) => unwrap(api.PATCH("/v1/issue-integrations/{integrationId}", { params, body })),
    keys.issueIntegrations(ws)
  )
  const rotate = useChange(
    () => unwrap(api.POST("/v1/issue-integrations/{integrationId}/webhook-secret", { params })),
    keys.issueIntegrations(ws)
  )
  const disconnect = useChange(
    () => unwrap(api.DELETE("/v1/issue-integrations/{integrationId}", { params })),
    keys.issueIntegrations(ws)
  )
  const newTarget = target.trim() !== (i.default_target ?? "")
  return (
    <SettingsPart title={name} text={[NAMES[i.provider], i.account, i.api_url].filter(Boolean).join(" · ")}>
      <ErrorAlert error={i.last_error} />
      <SaveForm
        changed={newTarget || !!token.trim() || !!secret.trim()}
        saving={save.isPending}
        error={save.error}
        onSave={() =>
          save.mutate(
            {
              ...(newTarget ? { default_target: target.trim() || null } : {}),
              ...(token.trim() ? { token: token.trim() } : {}),
              ...(secret.trim() ? { webhook_secret: secret.trim() } : {}),
            },
            {
              onSuccess: () => {
                setToken("")
                setSecret("")
                toast(t`Saved`)
              },
            }
          )
        }
      >
        <TargetField id={`target-${i.id}`} github={github} value={target} onChange={setTarget} />
        <TextField
          {...secretBox}
          id={`token-${i.id}`}
          label={github ? <Trans>Replace the token</Trans> : <Trans>Replace the API key</Trans>}
          hint={<Trans>Checked with the tracker before it replaces the old one. The current one is never shown.</Trans>}
          value={token}
          onChange={setToken}
        />
        {!github && (
          <TextField
            {...secretBox}
            id={`secret-${i.id}`}
            label={<Trans>Linear signing secret</Trans>}
            hint={
              i.webhook_secret_set ? (
                <Trans>A secret is set. Paste a new one to replace it.</Trans>
              ) : (
                <Trans>Not set yet, so Linear webhooks are refused.</Trans>
              )
            }
            value={secret}
            onChange={setSecret}
          />
        )}
      </SaveForm>
      <p className="text-sm text-muted-foreground">
        {github ? (
          <Trans>
            So Yuva hears of a change at once. In the repository or organization, open Settings, Webhooks, Add webhook.
            Paste the address, choose application/json, paste the secret, and select the Issues event.
          </Trans>
        ) : (
          <Trans>
            So Yuva hears of a change at once. In Linear, open Settings, API, Webhooks, New webhook. Paste the address,
            select Issues, then paste the signing secret Linear shows below.
          </Trans>
        )}
      </p>
      <CopyText value={i.webhook_url} />
      <div className="flex flex-wrap gap-2">
        {github && (
          <Button
            variant="outline"
            disabled={rotate.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Make a new webhook secret?</Trans>,
                description: (
                  <Trans>
                    You get a new secret once. Webhooks from GitHub are refused until you paste it into the webhook's
                    settings there.
                  </Trans>
                ),
                confirm: <Trans>Make a new secret</Trans>,
                run: () =>
                  rotate.mutate(undefined, {
                    onSuccess: (r) => r.webhook_secret && onSecret({ name, secret: r.webhook_secret }),
                  }),
              })
            }
          >
            {i.webhook_secret_set ? <Trans>Rotate secret</Trans> : <Trans>Make a secret</Trans>}
          </Button>
        )}
        <Button
          variant="destructive"
          disabled={disconnect.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Disconnect {name}?</Trans>,
              description: (
                <Trans>
                  The token is removed and every link to its issues is deleted. Progress already set on feedback stays.
                </Trans>
              ),
              confirm: <Trans>Disconnect</Trans>,
              run: () => disconnect.mutate(),
            })
          }
        >
          <Trans>Disconnect</Trans>
        </Button>
      </div>
      <ErrorAlert error={rotate.error ?? disconnect.error} />
      {dialog}
    </SettingsPart>
  )
}

export function IssueTrackersPage() {
  const { workspaceId: ws, canManage } = useSession()
  const [connecting, setConnecting] = useState(false)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const list = useQuery({
    queryKey: keys.issueIntegrations(ws),
    queryFn: () => unwrap(api.GET("/v1/issue-integrations")).then((r) => r.items),
    enabled: canManage,
  })
  const name = reveal?.name
  const add = (
    <Button onClick={() => setConnecting(true)}>
      <Trans>Connect a tracker</Trans>
    </Button>
  )
  return (
    <SettingsPage part="issue-trackers" actions={!!list.data?.length && add}>
      <Loaded
        query={list}
        empty={<Trans>Connect GitHub or Linear to create and link issues from feedback and ideas.</Trans>}
        action={add}
      >
        {(rows) => rows.map((i) => <Tracker key={i.id} i={i} onSecret={setReveal} />)}
      </Loaded>
      {connecting && <ConnectDialog onClose={() => setConnecting(false)} onSecret={setReveal} />}
      {reveal && (
        <SecretDialog
          title={<Trans>Webhook secret for {name}</Trans>}
          description={<Trans>Paste it into the webhook's settings at the tracker now. It is not shown again.</Trans>}
          secret={reveal.secret}
          onClose={() => setReveal(null)}
        />
      )}
    </SettingsPage>
  )
}
