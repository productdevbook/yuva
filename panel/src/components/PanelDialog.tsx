import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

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
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className={className} finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
