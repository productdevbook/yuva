import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export type ConfirmRequest = {
  title: React.ReactNode
  description: React.ReactNode
  confirm: React.ReactNode
  run: () => unknown
}

export function ConfirmDialog({
  request,
  onClose,
  onCancel = onClose,
}: {
  request: ConfirmRequest
  onClose?: () => void
  onCancel?: () => void
}) {
  const { t } = useLingui()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onCancel?.()}>
      <AlertDialogContent>
        <div className="y-dh">
          <AlertDialogTitle>{request.title}</AlertDialogTitle>
          <AlertDialogCancel variant="ghost" size="icon" aria-label={t`Close`}>
            <XIcon />
          </AlertDialogCancel>
        </div>
        <AlertDialogDescription className="y-db text-(--m)" render={<div />}>
          {request.description}
        </AlertDialogDescription>
        <div className="y-dfo">
          <span className="y-ac">
            <AlertDialogCancel>
              <Trans>Cancel</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                onClose?.()
                void request.run()
              }}
            >
              {request.confirm}
            </AlertDialogAction>
          </span>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
