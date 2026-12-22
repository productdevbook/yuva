import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useOpener } from "@/hooks/use-opener"

export function SheetPage({
  title,
  onClose,
  children,
}: {
  title: React.ReactNode
  onClose: () => void
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const opener = useOpener()
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent {...opener} showCloseButton={false} className="w-full!">
        <SheetHeader className="flex-row items-center justify-between">
          <SheetTitle>{title}</SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label={t`Close`} />}>
            <XIcon />
          </SheetClose>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
