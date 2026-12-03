import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { toast, useConfirm } from "@/components/common"
import { useBulkReport } from "@/components/common/BulkReport"
import { BulkBar } from "@/components/common/BulkBar"
import { useErrorText } from "@/components/common/text"
import { isActive, useBulkBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { Broadcast } from "@/lib/api"

export function deletable(b: Broadcast) {
  return b.state !== "scheduled" && !isActive(b)
}

export function BroadcastBulkBar({ items, selection }: { items: Broadcast[]; selection: Selection }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const bulk = useBulkBroadcasts()
  const [confirm, confirmDialog] = useConfirm()
  const [report, reportDialog] = useBulkReport()
  const n = selection.count
  const ask = () => {
    const ids = [...selection.chosen]
    if (ids.length === 0) return
    confirm({
      title: <Trans>Delete the selected broadcasts ({n})?</Trans>,
      description: (
        <Trans>Their reports and the lists of recipients are deleted. Conversations opened by replies stay.</Trans>
      ),
      confirm: <Trans>Delete</Trans>,
      run: () =>
        bulk.mutate(
          { ids, action: "delete" },
          {
            onSuccess: (r) => {
              report(r, (id) => items.find((b) => b.id === id)?.name ?? id)
              selection.stop()
            },
            onError: (e) => toast(errorText(e)),
          }
        ),
    })
  }
  useHotkeys({ Delete: ask }, n > 0)
  return (
    <>
      <BulkBar
        selection={selection}
        busy={bulk.isPending}
        placement="dock"
        actions={[
          {
            key: "delete",
            label: <Trans>Delete</Trans>,
            icon: <Trash2Icon aria-hidden />,
            bad: true,
            disabled: n === 0 || bulk.isPending,
            onClick: ask,
            title: t`Delete the selected broadcasts (Del)`,
            testId: "delete-selected",
          },
        ]}
      />
      {confirmDialog}
      {reportDialog}
    </>
  )
}
