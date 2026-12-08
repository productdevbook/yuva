import { Trans, useLingui } from "@lingui/react/macro"
import { MessagesSquareIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Card, CardPreview, PreviewBox, DangerCard, SaveCard } from "@/components/SettingsCard"
import { Dot } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useSlack, useSlackMutations } from "@/features/settings/slack/queries"
import { SlackInboxes } from "@/features/settings/slack/SlackInboxes"
import { useAddress } from "@/hooks/use-address"
import type { SlackConnectResult } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"

const GUIDE = "https://github.com/productdevbook/yuva/blob/main/docs/slack.md"
const COMMAND = /^![a-z]{1,20}$/

function useResultText(): Record<SlackConnectResult, string> {
  const { t } = useLingui()
  return {
    connected: t`Slack is connected.`,
    denied: t`The install was cancelled at Slack.`,
    expired: t`The install took longer than 10 minutes. Start again.`,
    session_mismatch: t`The install was finished in another browser session. Start again in this one.`,
    team_taken: t`That Slack workspace is connected to another Yuva workspace. Disconnect it there first.`,
    scope_missing: t`Slack granted fewer permissions than Yuva needs. Check the app's scopes in the guide and try again.`,
    failed: t`Slack refused the install or did not answer. Try again.`,
  }
}

function Workspace({ team, since, saved, error }: { team: string; since: string; saved: string; error?: string }) {
  const { update } = useSlackMutations()
  const [command, setCommand] = useState(saved)
  const [touched, setTouched] = useState(false)
  const c = command.trim()
  const bad = !COMMAND.test(c)
  return (
    <SaveCard
      icon={<MessagesSquareIcon />}
      title={team}
      text={<Trans>Slack workspace · connected {since}</Trans>}
      note={<Trans>An exclamation mark and 1 to 20 lowercase letters.</Trans>}
      changed={c !== saved}
      ready={!bad}
      saving={update.isPending}
      error={update.error}
      onSave={() => update.mutate(c)}
      preview={
        <CardPreview label={<Trans>Members who linked their Slack account answer in a post’s thread like this</Trans>}>
          <PreviewBox>
            <div className="flex flex-col gap-2 text-[13px]">
              <p>
                <code className="rounded bg-destructive/10 px-1 text-destructive">{c || saved}</code>{" "}
                <Trans>Hello, we sent your ticket again.</Trans>{" "}
                <span className="rounded-full border border-good/30 bg-good/10 px-2 text-xs text-good">
                  <Trans>Goes to the customer</Trans>
                </span>
              </p>
              <p>
                <Trans>The ticket mail is late; I opened an issue.</Trans>{" "}
                <span className="rounded-full border px-2 text-xs text-muted-foreground">
                  <Trans>Added as a note</Trans>
                </span>
              </p>
            </div>
          </PreviewBox>
        </CardPreview>
      }
    >
      {error && <ErrorAlert error={error} />}
      <div className="flex flex-col gap-1">
        <label htmlFor="slack-reply-command" className="text-[13px] font-medium">
          <Trans>Reply command</Trans>
        </label>
        <input
          id="slack-reply-command"
          maxLength={21}
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={(touched && bad) || undefined}
          className="h-8 w-32 rounded-lg border border-input bg-transparent px-2.5 font-mono text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          value={command}
          onBlur={() => setTouched(true)}
          onChange={(e) => setCommand(e.target.value)}
        />
        <p className={touched && bad ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {touched && bad ? (
            <Trans>Write an exclamation mark and 1 to 20 lowercase letters, such as !reply.</Trans>
          ) : (
            <Trans>A thread reply that starts with this goes to the customer; any other reply becomes a note.</Trans>
          )}
        </p>
      </div>
    </SaveCard>
  )
}

export function SlackPage() {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const slack = useSlack(canManage)
  const { connect, disconnect } = useSlackMutations()
  const [confirm, dialog] = useConfirm()
  const { params } = useAddress()
  const results = useResultText()
  const raw = params.get("result") ?? ""
  const result = raw in results ? (raw as SlackConnectResult) : null
  return (
    <SettingsPage
      part="slack"
      intro={
        <Trans>
          Post new conversations and mentions to a Slack channel and answer from the thread. The{" "}
          <a href={GUIDE} target="_blank" rel="noreferrer" className="font-medium text-primary">
            guide
          </a>{" "}
          shows how to set up the Slack app.
        </Trans>
      }
      meta={
        slack.data?.connected && (
          <Dot tone="good">
            <Trans>Connected</Trans>
          </Dot>
        )
      }
    >
      {result && <Card tone={result === "connected" ? undefined : "danger"} text={results[result]} />}
      <Loaded query={slack}>
        {(data) => {
          const team = data.team_name ?? ""
          const since = data.connected_at ? formatDate(data.connected_at, i18n.locale) : ""
          if (!data.available)
            return (
              <Card
                title={<Trans>Slack is not set up on this server</Trans>}
                text={
                  <Trans>
                    The server’s operator registers the Slack app and sets its credentials; the guide explains how.
                  </Trans>
                }
              />
            )
          if (!data.connected)
            return (
              <Card
                icon={<MessagesSquareIcon />}
                title={<Trans>Connect Slack</Trans>}
                text={<Trans>You approve the Yuva app in Slack, then come back here to choose the channels.</Trans>}
                foot={
                  <>
                    <p>
                      <Trans>Only owners and admins connect Slack.</Trans>
                    </p>
                    <Button
                      size="sm"
                      disabled={connect.isPending}
                      onClick={() =>
                        connect.mutate(undefined, { onSuccess: (r) => window.location.assign(r.authorize_url) })
                      }
                    >
                      <Trans>Connect Slack</Trans>
                    </Button>
                  </>
                }
              >
                <ErrorAlert error={connect.error} />
              </Card>
            )
          return (
            <>
              <Workspace
                key={data.reply_command}
                team={team}
                since={since}
                saved={data.reply_command}
                error={data.last_error}
              />
              <SlackInboxes />
              <DangerCard
                title={<Trans>Disconnect Slack</Trans>}
                text={
                  <Trans>
                    The bot token is revoked in Slack; every product’s channels and every member’s Slack link are
                    deleted. Replies in old threads no longer reach Yuva.
                  </Trans>
                }
                note={<Trans>This cannot be undone; you can connect Slack again later.</Trans>}
                action={
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={disconnect.isPending}
                    onClick={() =>
                      confirm({
                        title: <Trans>Disconnect {team}?</Trans>,
                        description: (
                          <Trans>
                            The bot token is revoked, and every Slack thread and every member’s Slack link is deleted.
                            Replies in old threads no longer reach Yuva.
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
            </>
          )
        }}
      </Loaded>
      {dialog}
    </SettingsPage>
  )
}
