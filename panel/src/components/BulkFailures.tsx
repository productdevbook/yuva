import { Trans, useLingui } from "@lingui/react/macro"

import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"

export type BulkFailure = { id: string; code: string; detail?: string }

export function BulkFailures({
  failed,
  name,
  onClose,
}: {
  failed: BulkFailure[]
  name: (id: string) => string | undefined
  onClose: () => void
}) {
  const { t } = useLingui()
  const count = failed.length
  if (count === 0) return null
  return (
    <PanelDialog title={t`${count} could not be changed`} onClose={onClose}>
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
        {failed.map((f) => (
          <li key={f.id} className="flex flex-col">
            <span className="font-medium">{name(f.id) ?? f.id}</span>
            <span className="text-muted-foreground">{f.detail ?? f.code}</span>
          </li>
        ))}
      </ul>
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
