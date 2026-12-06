import { Trans } from "@lingui/react/macro"

import { useChange } from "@/features/settings/queries"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import { api, unwrap, type Inbox } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function DeleteProduct({
  inbox,
  onDeleted,
  onClose,
}: {
  inbox: Inbox
  onDeleted: () => void
  onClose: () => void
}) {
  const { workspaceId: ws } = useSession()
  const name = inbox.name
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/inboxes/{inboxId}", { params: { path: { inboxId: inbox.id } } })),
    keys.inboxes(ws)
  )
  return (
    <TypedConfirm
      title={<Trans>Delete {name}?</Trans>}
      description={
        <Trans>All of its conversations, messages and attachments are deleted with it. This cannot be undone.</Trans>
      }
      label={<Trans>Type {name} to confirm</Trans>}
      expected={name}
      confirm={inbox.mailbox ? <Trans>Delete this mailbox</Trans> : <Trans>Delete product</Trans>}
      busy={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate(undefined, { onSuccess: onDeleted })}
      onClose={onClose}
    />
  )
}
