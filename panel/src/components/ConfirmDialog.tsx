import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { dialogFrame } from "@/components/PanelDialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { cn } from "@/lib/utils"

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
      <AlertDialogContent
        className={cn(
          dialogFrame,
          "data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-[480px] max-sm:data-[size=default]:max-w-none"
        )}
      >
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b py-2 ps-4 pe-2">
          <AlertDialogTitle className="min-w-0 flex-1 text-base leading-[22px] font-semibold">
            {request.title}
          </AlertDialogTitle>
          <AlertDialogCancel variant="ghost" size="icon" aria-label={t`Close`}>
            <XIcon />
          </AlertDialogCancel>
        </div>
        <AlertDialogDescription className="min-h-0 overflow-y-auto p-4 text-start text-ink">
          {request.description}
        </AlertDialogDescription>
        <AlertDialogFooter className="mx-0 mb-0 flex-row flex-wrap justify-end rounded-b-xl bg-transparent px-4 py-3">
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
