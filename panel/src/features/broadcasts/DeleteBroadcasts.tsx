import { Trans } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { SelectionBar } from "@/components/SelectionBar"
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
  const ask = () =>
    confirm({
      title: <Trans>Delete the selected broadcasts ({n})?</Trans>,
      description: (
        <Trans>Their reports and the lists of recipients are deleted. Conversations opened by replies stay.</Trans>
      ),
      confirm: <Trans>Delete</Trans>,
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
    <SelectionBar selection={selection}>
      <Button variant="destructive" disabled={bulk.isPending} onClick={ask}>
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
    </SelectionBar>
  )
}
