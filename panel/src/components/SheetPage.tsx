import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useOpener } from "@/hooks/use-opener"

export function SheetPage({
  title,
  onClose,
  footer,
  children,
}: {
  title: React.ReactNode
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const opener = useOpener()
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent {...opener} showCloseButton={false}>
        <div className="y-dh">
          <SheetTitle render={<h2 />} className="flex-1 font-semibold">
            {title}
          </SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon" aria-label={t`Close`} />}>
            <XIcon />
          </SheetClose>
        </div>
        <div className="y-db flex min-h-0 flex-col gap-4">{children}</div>
        {footer && <div className="y-dfo flex-wrap">{footer}</div>}
      </SheetContent>
    </Sheet>
  )
}
