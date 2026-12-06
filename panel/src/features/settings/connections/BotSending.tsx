import { Trans } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SwitchField } from "@/features/settings/inputs"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { meKey, useSession } from "@/lib/session"

export function BotSending() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const workspace = useWorkspaceSettings()
  const save = useMutation({
    mutationFn: (on: boolean) => unwrap(api.PATCH("/v1/workspace", { body: { bots_may_send: on } })),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(ws), w)
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
  const on = workspace.data?.bots_may_send ?? false
  return (
    <>
      <SwitchField
        id="bots-may-send"
        label={<Trans>Bots may send</Trans>}
        hint={
          on ? (
            <Trans>API keys and assistants deliver replies at once, without a member reviewing them first.</Trans>
          ) : (
            <Trans>When off, API keys can only write drafts, and a member reviews and sends them.</Trans>
          )
        }
        checked={on}
        disabled={save.isPending || !workspace.data}
        onChange={(v) =>
          v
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
      />
      <ErrorAlert error={workspace.error ?? save.error} />
      {dialog}
    </>
  )
}
