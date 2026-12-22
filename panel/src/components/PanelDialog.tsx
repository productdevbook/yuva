import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useOpener } from "@/hooks/use-opener"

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
  const opener = useOpener(finalFocus)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent {...opener} showCloseButton={false} className={className}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
