import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { CodeForm } from "@/features/settings/CodeForm"
import { TextField } from "@/features/settings/inputs"
import { useMySlack, useMySlackMutations } from "@/features/settings/slack/queries"
import { useConfirm } from "@/lib/confirm"
import { toast } from "@/lib/toast"

export function SlackAccount() {
  const { t } = useLingui()
  const link = useMySlack().data
  const { start, confirm: check, unlink } = useMySlackMutations()
  const [confirm, dialog] = useConfirm()
  const [email, setEmail] = useState("")
  if (!link) return null
  const who = link.slack_user_name ?? link.slack_user_id ?? ""
  const send = () => start.mutate(email.trim() || undefined)
  return (
    <SettingsPart
      title={<Trans>Slack account</Trans>}
      text={<Trans>Link your Slack user so replies you write in Slack threads are written as you.</Trans>}
    >
      {link.linked ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="truncate font-medium">{who}</span>
          <Button
            variant="outline"
            disabled={unlink.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Unlink your Slack account?</Trans>,
                description: <Trans>Replies you write in Slack threads no longer reach Yuva.</Trans>,
                confirm: <Trans>Unlink</Trans>,
                run: () => unlink.mutate(undefined, { onSuccess: () => toast(t`Slack account unlinked`) }),
              })
            }
          >
            <Trans>Unlink</Trans>
          </Button>
        </div>
      ) : link.code_expires_at ? (
        <>
          <p className="text-sm text-muted-foreground">
            <Trans>Slack sent a 6-digit code to {who} as a direct message.</Trans>
          </p>
          <CodeForm
            submit={<Trans>Link</Trans>}
            busy={check.isPending || start.isPending}
            error={check.error}
            onCode={(code) => check.mutate(code, { onSuccess: () => toast(t`Slack account linked`) })}
            onResend={send}
          />
        </>
      ) : (
        <form
          className="flex flex-col gap-4"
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
      )}
      <ErrorAlert error={start.error ?? unlink.error} />
      {dialog}
    </SettingsPart>
  )
}
