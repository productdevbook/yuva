import { Trans } from "@lingui/react/macro"
import { MailMinusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { ListBulk } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useBulkSubscriptions } from "@/features/broadcasts/listQueries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { Subscription } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export function SubscriberBulk({
  listId,
  items,
  selection,
}: {
  listId: string
  items: Subscription[]
  selection: Selection
}) {
  const errorText = useErrorText()
  const bulk = useBulkSubscriptions(listId)
  const [confirm, dialog] = useConfirm()
  const [failed, setFailed] = useState<BulkFailure[]>([])
  const n = selection.count
  const send = (action: "unsubscribe" | "delete") =>
    bulk.mutate(
      { ids: selection.chosen, action },
      {
        onSuccess: (r) => {
          setFailed(r.failed)
          if (r.failed.length === 0) selection.stop()
        },
        onError: (e) => toast(errorText(e)),
      }
    )
  const askUnsubscribe = () =>
    confirm({
      title: <Trans>Unsubscribe the selected subscribers ({n})?</Trans>,
      description: (
        <Trans>
          They get no more mail from this list, and it is recorded that the team unsubscribed them. Only they can
          subscribe again, by confirming a mail.
        </Trans>
      ),
      confirm: <Trans>Unsubscribe</Trans>,
      run: () => send("unsubscribe"),
    })
  const askDelete = () =>
    confirm({
      title: <Trans>Delete the selected subscriptions ({n})?</Trans>,
      description: (
        <Trans>
          Their consent records are deleted with them, so you can no longer show how they agreed. To stop mailing them,
          unsubscribe them instead.
        </Trans>
      ),
      confirm: <Trans>Delete</Trans>,
      run: () => send("delete"),
    })
  useHotkeys({ [SHORTCUTS.deleteForever]: askDelete })
  return (
    <ListBulk selection={selection}>
      <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={askUnsubscribe}>
        <MailMinusIcon data-icon="inline-start" />
        <Trans context="bulk action">Remove from list</Trans>
      </Button>
      <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={askDelete}>
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
      <BulkFailures
        failed={failed}
        name={(id) => items.find((s) => s.id === id)?.email}
        onClose={() => {
          setFailed([])
          selection.stop()
        }}
      />
      {dialog}
    </ListBulk>
  )
}
