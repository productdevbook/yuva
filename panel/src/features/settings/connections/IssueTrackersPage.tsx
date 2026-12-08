import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConnectCard, NAMES, secretBox, TargetField, type Reveal } from "@/features/settings/connections/ConnectTracker"
import { Card, CardPreview, DangerCard, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { Lead } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type IssueIntegration, type IssueIntegrationUpdate } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

function IssuePreview({ i, target }: { i: IssueIntegration; target: string }) {
  const { t } = useLingui()
  const title = t`Ticket e-mail does not arrive after payment`
  const body = t`In some purchases the payment completes but no ticket e-mail is sent. Three customers reported it today.`
  const link = `${window.location.origin}/inbox/conversations/9c2e5d1a`
  const github = i.provider === "github"
  return (
    <CardPreview
      label={
        <Trans>
          An issue opened from Yuva looks like this at the tracker; its last line links back to the conversation
        </Trans>
      }
    >
      <PreviewBox>
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-full bg-good px-2 py-0.5 font-medium text-white">
              <Trans>Open</Trans>
            </span>
            {target || (github ? t`owner/repo` : t`Team`)}
          </p>
          <p className="border-b pb-2 text-base font-medium">
            {title} <span className="text-muted-foreground">#482</span>
          </p>
          <p className="border-b pb-2 text-[13px]">{body}</p>
          <p className="text-[13px] break-all">
            <Trans>From Yuva:</Trans> <span className="text-primary">{link}</span>
          </p>
        </div>
      </PreviewBox>
    </CardPreview>
  )
}

function Settings({ i }: { i: IssueIntegration }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const [target, setTarget] = useState(i.default_target ?? "")
  const [token, setToken] = useState("")
  const [secret, setSecret] = useState("")
  const github = i.provider === "github"
  const save = useChange(
    (body: IssueIntegrationUpdate) =>
      unwrap(api.PATCH("/v1/issue-integrations/{integrationId}", { params: { path: { integrationId: i.id } }, body })),
    keys.issueIntegrations(ws)
  )
  const newTarget = target.trim() !== (i.default_target ?? "")
  const host = i.api_url ? new URL(i.api_url).host : github ? "github.com" : "linear.app"
  const since = formatDate(i.created_at, i18n.locale)
  return (
    <SaveCard
      title={i.name}
      text={
        <>
          {[NAMES[i.provider], i.account, host].filter(Boolean).join(" · ")} · <Trans>connected {since}</Trans>
        </>
      }
      preview={<IssuePreview i={i} target={target.trim()} />}
      note={<Trans>An empty token field keeps the current token.</Trans>}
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
            },
          }
        )
      }
    >
      {i.last_error && <ErrorAlert error={i.last_error} />}
      <div className="max-w-[400px]">
        <TargetField id={`target-${i.id}`} github={github} value={target} onChange={setTarget} />
      </div>
      <TextField
        {...secretBox}
        id={`token-${i.id}`}
        label={github ? <Trans>Replace the token</Trans> : <Trans>Replace the API key</Trans>}
        hint={<Trans>Checked with the tracker before it replaces the old one. The current one is never shown.</Trans>}
        placeholder={github ? "github_pat_…" : "lin_api_…"}
        className="max-w-[400px]"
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
          className="max-w-[400px]"
          value={secret}
          onChange={setSecret}
        />
      )}
    </SaveCard>
  )
}

function Hook({ i, fresh, onFresh }: { i: IssueIntegration; fresh: string; onFresh: (s: string) => void }) {
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const github = i.provider === "github"
  const rotate = useChange(
    () =>
      unwrap(
        api.POST("/v1/issue-integrations/{integrationId}/webhook-secret", { params: { path: { integrationId: i.id } } })
      ),
    keys.issueIntegrations(ws)
  )
  const name = NAMES[i.provider]
  return (
    <Card
      tone={fresh ? "warn" : undefined}
      title={<Trans>{name} webhook</Trans>}
      text={
        github ? (
          <Trans>
            So Yuva hears of a change at once. In the repository or organization, open Settings › Webhooks › Add
            webhook; paste the address, choose application/json, paste the secret and select the Issues event.
          </Trans>
        ) : (
          <Trans>
            So Yuva hears of a change at once. In Linear, open Settings › API › Webhooks › New webhook; paste the
            address, select Issues, then paste the signing secret Linear shows into the card above.
          </Trans>
        )
      }
      foot={
        <>
          <p>
            {fresh ? (
              <Trans>Shown only now; paste it into the webhook at the tracker.</Trans>
            ) : github ? (
              <Trans>A new secret is shown once; GitHub’s webhooks are refused until you paste it there.</Trans>
            ) : (
              <Trans>Linear makes the signing secret; you paste it above.</Trans>
            )}
          </p>
          {fresh ? (
            <Button variant="outline" size="sm" onClick={() => onFresh("")}>
              <Trans>Done</Trans>
            </Button>
          ) : (
            github && (
              <Button
                variant="outline"
                size="sm"
                disabled={rotate.isPending}
                onClick={() =>
                  confirm({
                    title: <Trans>Make a new webhook secret?</Trans>,
                    description: (
                      <Trans>
                        You get a new secret once. Webhooks from GitHub are refused until you paste it into the
                        webhook’s settings there.
                      </Trans>
                    ),
                    confirm: <Trans>Make a new secret</Trans>,
                    run: () =>
                      rotate.mutate(undefined, { onSuccess: (r) => r.webhook_secret && onFresh(r.webhook_secret) }),
                  })
                }
              >
                {i.webhook_secret_set ? <Trans>Rotate secret…</Trans> : <Trans>Make a secret</Trans>}
              </Button>
            )
          )}
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-medium">
          <Trans>Address</Trans>
        </span>
        <CopyText value={i.webhook_url} />
      </div>
      {fresh && (
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium">
            <Trans>Secret</Trans>
          </span>
          <CopyText value={fresh} />
        </div>
      )}
      <ErrorAlert error={rotate.error} />
      {dialog}
    </Card>
  )
}

function Disconnect({ i }: { i: IssueIntegration }) {
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const disconnect = useChange(
    () => unwrap(api.DELETE("/v1/issue-integrations/{integrationId}", { params: { path: { integrationId: i.id } } })),
    keys.issueIntegrations(ws)
  )
  const name = i.name
  return (
    <>
      <DangerCard
        title={<Trans>Disconnect {name}</Trans>}
        text={
          <Trans>
            The token is removed and every link to its issues is deleted. Progress already set on feedback stays;
            nothing changes at the tracker.
          </Trans>
        }
        note={<Trans>This cannot be undone; you can connect it again later.</Trans>}
        action={
          <Button
            variant="destructive"
            size="sm"
            disabled={disconnect.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Disconnect {name}?</Trans>,
                description: (
                  <Trans>
                    The token is removed and every link to its issues is deleted. Progress already set on feedback
                    stays.
                  </Trans>
                ),
                confirm: <Trans>Disconnect</Trans>,
                run: () => disconnect.mutate(),
              })
            }
          >
            <Trans>Disconnect…</Trans>
          </Button>
        }
      />
      <ErrorAlert error={disconnect.error} />
      {dialog}
    </>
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
  const count = list.data?.length ?? 0
  return (
    <SettingsPage
      part="issue-trackers"
      intro={<Trans>Open a GitHub or Linear issue from feedback and ideas, or link one that exists.</Trans>}
      meta={count > 0 && <Badge variant="outline">{count}</Badge>}
      actions={
        <Button onClick={() => setConnecting(true)}>
          <PlusIcon data-icon="inline-start" />
          <Trans>Connect a tracker</Trans>
        </Button>
      }
    >
      {list.data?.map((i) => {
        const name = i.name
        const target = i.default_target
        return (
          <Lead key={i.id}>
            {target ? (
              <Trans>
                <b>{name}</b> is connected. When nobody picks a target, new issues go to <b>{target}</b>; when a linked
                issue changes, the feedback’s progress follows.
              </Trans>
            ) : (
              <Trans>
                <b>{name}</b> is connected. When a linked issue changes, the feedback’s progress follows.
              </Trans>
            )}
          </Lead>
        )
      })}
      {connecting && <ConnectCard onClose={() => setConnecting(false)} onSecret={setReveal} />}
      <Loaded
        query={list}
        empty={
          !connecting && <Trans>Connect GitHub or Linear to create and link issues from feedback and ideas.</Trans>
        }
      >
        {(rows) =>
          rows.map((i) => (
            <div key={i.id} className="flex flex-col gap-3">
              <Settings key={`${i.default_target}`} i={i} />
              <Hook
                i={i}
                fresh={reveal?.id === i.id ? reveal.secret : ""}
                onFresh={(secret) => setReveal(secret ? { id: i.id, secret } : null)}
              />
              <Disconnect i={i} />
            </div>
          ))
        }
      </Loaded>
    </SettingsPage>
  )
}
