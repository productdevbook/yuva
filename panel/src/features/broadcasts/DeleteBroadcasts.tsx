import { plural } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { ListBulk } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useBulkBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { Broadcast } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export function DeleteBroadcasts({ items, selection }: { items: Broadcast[]; selection: Selection }) {
  const errorText = useErrorText()
  const bulk = useBulkBroadcasts()
  const [confirm, dialog] = useConfirm()
  const [failed, setFailed] = useState<BulkFailure[]>([])
  const n = selection.count
  const chosen = items.filter((b) => selection.chosen.includes(b.id))
  const ask = () =>
    confirm({
      title: plural(n, { one: "Delete # broadcast?", other: "Delete # broadcasts?" }),
      description: (
        <span className="flex flex-col gap-2">
          <span dir="auto">{chosen.map((b) => b.name).join(", ")}</span>
          <span className="text-ink-quiet">
            {chosen.some((b) => b.state !== "draft") ? (
              <Trans>
                The reports of sent broadcasts are deleted too; the e-mails stay in the recipients’ mailboxes. This
                cannot be undone.
              </Trans>
            ) : (
              <Trans>Drafts are deleted. This cannot be undone.</Trans>
            )}
          </span>
        </span>
      ),
      confirm: plural(n, { one: "Delete # broadcast", other: "Delete # broadcasts" }),
      run: () =>
        bulk.mutate(
          { ids: selection.chosen, action: "delete" },
          {
            onSuccess: (r) => {
              setFailed(r.failed)
              if (r.failed.length === 0) selection.stop()
            },
            onError: (e) => toast(errorText(e)),
          }
        ),
    })
  useHotkeys({ [SHORTCUTS.deleteForever]: ask })
  return (
    <ListBulk selection={selection}>
      <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={ask}>
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
      <BulkFailures
        failed={failed}
        name={(id) => items.find((b) => b.id === id)?.name}
        onClose={() => {
          setFailed([])
          selection.stop()
        }}
      />
      {dialog}
    </ListBulk>
  )
}
