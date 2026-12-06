import { Trans } from "@lingui/react/macro"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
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
  return (
    <AlertDialog open onOpenChange={(open) => !open && onCancel?.()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{request.title}</AlertDialogTitle>
          <AlertDialogDescription>{request.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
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
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
