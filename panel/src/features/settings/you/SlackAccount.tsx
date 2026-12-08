import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Card, CardRow } from "@/components/SettingsCard"
import { Dot } from "@/components/SettingsBlocks"
import { CodeForm } from "@/features/settings/CodeForm"
import { TextField } from "@/features/settings/inputs"
import { useMySlack, useMySlackMutations } from "@/features/settings/slack/queries"
import { useConfirm } from "@/lib/confirm"

export function SlackAccount() {
  const link = useMySlack().data
  const { start, confirm: check, unlink } = useMySlackMutations()
  const [confirm, dialog] = useConfirm()
  const [email, setEmail] = useState("")
  if (!link) return null
  const who = link.slack_user_name ?? link.slack_user_id ?? ""
  const send = () => start.mutate(email.trim() || undefined)
  const error = start.error ?? unlink.error
  return (
    <Card
      title={<Trans>Slack account</Trans>}
      text={<Trans>Replies you write in Slack threads reach Yuva in your name.</Trans>}
      rows={
        link.linked && (
          <div className="border-t">
            <CardRow
              title={who}
              end={
                <>
                  <Dot tone="good">
                    <Trans>Linked</Trans>
                  </Dot>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={unlink.isPending}
                    onClick={() =>
                      confirm({
                        title: <Trans>Unlink your Slack account?</Trans>,
                        description: <Trans>Replies you write in Slack threads no longer reach Yuva.</Trans>,
                        confirm: <Trans>Unlink</Trans>,
                        run: () => unlink.mutate(),
                      })
                    }
                  >
                    <Trans>Unlink…</Trans>
                  </Button>
                </>
              }
            />
          </div>
        )
      }
      foot={
        link.linked && (
          <p>
            <Trans>If you unlink it, replies you write in Slack do not reach Yuva.</Trans>
          </p>
        )
      }
    >
      {!link.linked &&
        (link.code_expires_at ? (
          <>
            <p className="text-[13px] text-muted-foreground">
              <Trans>Slack sent a 6-digit code to {who} as a direct message.</Trans>
            </p>
            <CodeForm
              submit={<Trans>Link</Trans>}
              busy={check.isPending || start.isPending}
              error={check.error}
              onCode={(code) => check.mutate(code)}
              onResend={send}
            />
          </>
        ) : (
          <form
            className="flex max-w-[400px] flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <TextField
              id="slack-email"
              label={<Trans>Slack e-mail address</Trans>}
              hint={<Trans>Only if your Slack account uses another address than this one. Optional.</Trans>}
              type="email"
              autoComplete="off"
              value={email}
              onChange={setEmail}
            />
            <Button type="submit" variant="outline" className="self-start" disabled={start.isPending}>
              <Trans>Send me a code</Trans>
            </Button>
          </form>
        ))}
      <ErrorAlert error={error} />
      {dialog}
    </Card>
  )
}
