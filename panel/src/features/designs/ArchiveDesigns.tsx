import { Trans } from "@lingui/react/macro"
import { ArchiveIcon } from "lucide-react"
import { useState } from "react"

import { BulkFailures, type BulkFailure } from "@/components/BulkFailures"
import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { useBulkDesigns } from "@/features/designs/designQueries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { EmailDesignSummary } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export function ArchiveDesigns({ designs, selection }: { designs: EmailDesignSummary[]; selection: Selection }) {
  const errorText = useErrorText()
  const bulk = useBulkDesigns()
  const [confirm, dialog] = useConfirm()
  const [failed, setFailed] = useState<BulkFailure[]>([])
  const n = selection.count
  const ask = () =>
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
        <ArchiveIcon data-icon="inline-start" />
        <Trans>Archive</Trans>
      </Button>
      <BulkFailures
        failed={failed}
        name={(id) => designs.find((d) => d.id === id)?.name}
        onClose={() => {
          setFailed([])
          selection.stop()
        }}
      />
      {dialog}
    </SelectionBar>
  )
}
