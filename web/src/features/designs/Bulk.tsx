import { Trans, useLingui } from "@lingui/react/macro"
import { ArchiveIcon, Trash2Icon } from "lucide-react"

import { toast, useConfirm } from "@/components/common"
import { BulkBar } from "@/components/common/BulkBar"
import { useBulkReport } from "@/components/common/BulkReport"
import { useErrorText } from "@/components/common/text"
import { useBulkDesigns, useBulkImages } from "@/features/designs/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { EmailDesignSummary, EmailImage } from "@/lib/api"

export function DesignBulkBar({ items, selection }: { items: EmailDesignSummary[]; selection: Selection }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const bulk = useBulkDesigns()
  const [confirm, confirmDialog] = useConfirm()
  const [report, reportDialog] = useBulkReport()
  const n = selection.count
  const ask = () => {
    if (n === 0) return
    confirm({
      title: <Trans>Archive the selected designs ({n})?</Trans>,
      description: (
        <Trans>
          They leave the list of designs. Their versions are kept. Drafts that use them still send, and you can restore
          them from the archive.
        </Trans>
      ),
      confirm: <Trans>Archive</Trans>,
      run: () =>
        bulk.mutate(
          { ids: selection.chosen, action: "delete" },
          {
            onSuccess: (r) => {
              report(r, (id) => items.find((d) => d.id === id)?.name ?? id)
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
            key: "archive",
            label: <Trans>Archive</Trans>,
            icon: <ArchiveIcon aria-hidden />,
            bad: true,
            disabled: n === 0 || bulk.isPending,
            onClick: ask,
            title: t`Archive the selected designs (Del)`,
            testId: "archive-selected",
          },
        ]}
      />
      {confirmDialog}
      {reportDialog}
    </>
  )
}

export function ImageBulkBar({ items, selection }: { items: EmailImage[]; selection: Selection }) {
  const errorText = useErrorText()
  const bulk = useBulkImages()
  const [confirm, confirmDialog] = useConfirm()
  const [report, reportDialog] = useBulkReport()
  const n = selection.count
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
            onClick: () =>
              confirm({
                title: <Trans>Delete the selected images ({n})?</Trans>,
                description: <Trans>Their addresses stop working at once.</Trans>,
                confirm: <Trans>Delete</Trans>,
                run: () =>
                  bulk.mutate(
                    { ids: selection.chosen, action: "delete" },
                    {
                      onSuccess: (r) => {
                        report(r, (id) => items.find((i) => i.id === id)?.filename ?? id)
                        selection.stop()
                      },
                      onError: (e) => toast(errorText(e)),
                    }
                  ),
              }),
            testId: "delete-selected",
          },
        ]}
      />
      {confirmDialog}
      {reportDialog}
    </>
  )
}
