import { Trans } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { CheckLine } from "@/components/SettingsBlocks"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { meKey, useSession } from "@/lib/session"

function Form({ saved }: { saved: boolean }) {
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

export function BotSending() {
  const workspace = useWorkspaceSettings()
  if (!workspace.data) return null
  return <Form key={String(workspace.data.bots_may_send)} saved={workspace.data.bots_may_send} />
}
