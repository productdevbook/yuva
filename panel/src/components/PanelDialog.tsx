import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useOpener } from "@/hooks/use-opener"
import { cn } from "@/lib/utils"

const WIDTHS: Record<string, string> = {
  "sm:max-w-[560px]": "y-w560",
  "sm:max-w-[640px]": "y-w640",
  "sm:max-w-md": "sm:w-[min(28rem,100%)]",
  "sm:max-w-lg": "sm:w-[min(32rem,100%)]",
  "sm:max-w-xl": "sm:w-[min(36rem,100%)]",
  "sm:max-w-2xl": "sm:w-[min(42rem,100%)]",
  "sm:max-w-3xl": "sm:w-[min(48rem,100%)]",
}

export function dialogWidth(className?: string) {
  return (className ?? "")
    .split(/\s+/)
    .map((c) => WIDTHS[c] ?? c)
    .join(" ")
}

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
      <DialogContent {...opener} showCloseButton={false} className={dialogWidth(className)}>
        <div className="y-dh">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose render={<Button variant="ghost" size="icon" aria-label={t`Close`} />}>
            <XIcon />
          </DialogClose>
        </div>
        <div className={cn("y-db flex min-h-0 flex-1 flex-col gap-4")}>
          {description && <DialogDescription>{description}</DialogDescription>}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
