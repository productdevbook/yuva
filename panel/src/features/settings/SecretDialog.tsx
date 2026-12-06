import { Trans } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"

export function SecretDialog({
  title,
  description,
  secret,
  example,
  onClose,
}: {
  title: React.ReactNode
  description: React.ReactNode
  secret: string
  example?: string
  onClose: () => void
}) {
  return (
    <PanelDialog title={title} description={description} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-4">
        <CopyText value={secret} />
        {example && <CopyText value={example} />}
      </div>
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>Done</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
