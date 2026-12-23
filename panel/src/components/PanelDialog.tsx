import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useOpener } from "@/hooks/use-opener"
import { cn } from "@/lib/utils"

export const dialogFrame =
  "flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px] max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92svh] max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"

export function PanelDialog({
  title,
  description,
  onClose,
  className,
  finalFocus,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  onClose: () => void
  className?: string
  finalFocus?: () => HTMLElement | boolean
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const opener = useOpener(finalFocus)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent {...opener} showCloseButton={false} className={cn(dialogFrame, className)}>
        <DialogHeader className="min-h-14 shrink-0 flex-row items-center gap-2 border-b py-2 ps-4 pe-2">
          <DialogTitle className="min-w-0 flex-1">{title}</DialogTitle>
          <DialogClose render={<Button variant="ghost" size="icon" aria-label={t`Close`} />}>
            <XIcon />
          </DialogClose>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {description && <DialogDescription>{description}</DialogDescription>}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
