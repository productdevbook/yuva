import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { CardPreview, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { CheckLine } from "@/components/SettingsBlocks"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { meKey, useSession } from "@/lib/session"

function BotMessage({ name, on }: { name: string; on: boolean }) {
  return (
    <CardPreview
      label={
        on ? (
          <Trans>A bot’s reply reaches the customer like this</Trans>
        ) : (
          <Trans>A bot’s reply waits in the conversation like this</Trans>
        )
      }
    >
      <PreviewBox>
        <div className="flex gap-2.5">
          <PersonAvatar name={name} size="sm" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-medium">{name}</span>
              <span className="rounded border px-1 text-[11px] text-muted-foreground">
                <Trans>Bot</Trans>
              </span>
              <span className="text-xs text-muted-foreground">{on ? <Trans>Sent</Trans> : <Trans>Draft</Trans>}</span>
            </p>
            <p className="text-[13px]">
              <Trans>
                Hello, we sent your ticket again; if it does not arrive in a few minutes, please check spam.
              </Trans>
            </p>
            {!on && (
              <div className="flex gap-1.5">
                <Button type="button" variant="outline" size="xs" tabIndex={-1}>
                  <Trans>Edit</Trans>
                </Button>
                <Button type="button" size="xs" tabIndex={-1}>
                  <Trans>Send</Trans>
                </Button>
              </div>
            )}
          </div>
        </div>
      </PreviewBox>
    </CardPreview>
  )
}

function Form({ saved, botName }: { saved: boolean; botName: string }) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [on, setOn] = useState(saved)
  const [confirm, dialog] = useConfirm()
  const save = useMutation({
    mutationFn: (v: boolean) => unwrap(api.PATCH("/v1/workspace", { body: { bots_may_send: v } })),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(ws), w)
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
  return (
    <SaveCard
      title={<Trans>Bots may send</Trans>}
      text={<Trans>When off, API keys and assistants only write drafts; a member reviews and sends them.</Trans>}
      note={<Trans>Turning it on asks once more on Save; turning it off takes effect at once.</Trans>}
      preview={<BotMessage name={botName} on={on} />}
      changed={on !== saved}
      saving={save.isPending}
      error={save.error}
      onSave={() =>
        on
          ? confirm({
              title: <Trans>Let bots send replies?</Trans>,
              description: (
                <Trans>
                  API keys and assistants will deliver replies at once. Customers receive what they write, with nobody
                  reviewing it first. You can turn this off again at any time.
                </Trans>
              ),
              confirm: <Trans>Turn on</Trans>,
              run: () => save.mutate(true),
            })
          : save.mutate(false)
      }
    >
      <CheckLine
        id="bots-may-send"
        title={<Trans>Deliver replies at once</Trans>}
        hint={<Trans>Customers get what they write, with nobody reviewing it first.</Trans>}
        checked={on}
        onChange={setOn}
      />
      {dialog}
    </SaveCard>
  )
}

export function BotSending({ botName }: { botName?: string }) {
  const { t } = useLingui()
  const workspace = useWorkspaceSettings()
  if (!workspace.data) return null
  return (
    <Form
      key={String(workspace.data.bots_may_send)}
      saved={workspace.data.bots_may_send}
      botName={botName || t`Support bot`}
    />
  )
}
