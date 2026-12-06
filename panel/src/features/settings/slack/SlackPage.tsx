import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useSlack, useSlackMutations } from "@/features/settings/slack/queries"
import { SlackInboxes } from "@/features/settings/slack/SlackInboxes"
import { useAddress } from "@/hooks/use-address"
import { useConfirm } from "@/lib/confirm"
import type { SlackConnectResult } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const GUIDE = "https://github.com/productdevbook/yuva/blob/main/docs/slack.md"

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

function ReplyCommand({ saved }: { saved: string }) {
  const { update } = useSlackMutations()
  const [command, setCommand] = useState(saved)
  return (
    <SaveForm
      changed={command.trim() !== saved}
      ready={!!command.trim()}
      saving={update.isPending}
      error={update.error}
      onSave={() => update.mutate(command.trim())}
    >
      <TextField
        id="slack-reply-command"
        label={<Trans>Reply command</Trans>}
        hint={
          <Trans>
            A thread reply that starts with this goes to the customer. Any other reply becomes a note. An exclamation
            mark and 1 to 20 lowercase letters.
          </Trans>
        }
        maxLength={21}
        autoCapitalize="off"
        spellCheck={false}
        value={command}
        onChange={setCommand}
      />
    </SaveForm>
  )
}

export function SlackPage() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const slack = useSlack(canManage)
  const { connect, disconnect } = useSlackMutations()
  const [confirm, dialog] = useConfirm()
  const { params } = useAddress()
  const results = useResultText()
  const raw = params.get("result") ?? ""
  const result = raw in results ? (raw as SlackConnectResult) : null
  return (
    <SettingsPage part="slack">
      <p className="text-sm text-muted-foreground">
        <Trans>
          Post new conversations and mentions to a Slack channel, and answer from the thread. The{" "}
          <a href={GUIDE} target="_blank" rel="noreferrer" className="underline">
            guide
          </a>{" "}
          shows how to set up the Slack app.
        </Trans>
      </p>
      {result && (
        <Alert variant={result === "connected" ? "default" : "destructive"}>
          <AlertDescription>{results[result]}</AlertDescription>
        </Alert>
      )}
      <Loaded query={slack}>
        {(data) => {
          const team = data.team_name ?? ""
          const since = data.connected_at ? formatDateTime(data.connected_at, i18n.locale) : ""
          if (!data.available)
            return (
              <p className="text-sm">
                <Trans>This server has no Slack app set up, so Slack cannot be connected.</Trans>{" "}
                <Trans>
                  The server's operator registers the Slack app and sets its credentials. The guide explains how.
                </Trans>
              </p>
            )
          if (!data.connected)
            return (
              <>
                <Button
                  className="self-start"
                  disabled={connect.isPending}
                  onClick={() =>
                    connect.mutate(undefined, { onSuccess: (r) => window.location.assign(r.authorize_url) })
                  }
                >
                  <Trans>Connect Slack</Trans>
                </Button>
                <ErrorAlert error={connect.error} />
              </>
            )
          return (
            <>
              <SettingsPart title={team} text={<Trans>Connected {since}</Trans>}>
                <ErrorAlert error={data.last_error} />
                <ReplyCommand key={data.reply_command} saved={data.reply_command} />
                <Button
                  variant="destructive"
                  className="self-start"
                  disabled={disconnect.isPending}
                  onClick={() =>
                    confirm({
                      title: <Trans>Disconnect {team}?</Trans>,
                      description: (
                        <Trans>
                          The bot token is revoked, and every Slack thread and every member's Slack link is deleted.
                          Replies in old threads no longer reach Yuva.
                        </Trans>
                      ),
                      confirm: <Trans>Disconnect</Trans>,
                      run: () => disconnect.mutate(undefined, { onSuccess: () => toast(t`Slack disconnected`) }),
                    })
                  }
                >
                  <Trans>Disconnect</Trans>
                </Button>
                <ErrorAlert error={disconnect.error} />
              </SettingsPart>
              <SlackInboxes />
            </>
          )
        }}
      </Loaded>
      {dialog}
    </SettingsPage>
  )
}
