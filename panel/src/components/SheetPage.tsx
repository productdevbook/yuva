import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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
      <SheetContent
        {...opener}
        showCloseButton={false}
        className="w-full! gap-0 data-[side=right]:sm:max-w-[560px] data-[side=left]:sm:max-w-[560px]"
      >
        <SheetHeader className="min-h-14 shrink-0 flex-row items-center gap-2 border-b py-2 ps-4 pe-2">
          <SheetTitle className="min-w-0 flex-1 text-base leading-[22px] font-semibold">{title}</SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon" aria-label={t`Close`} />}>
            <XIcon />
          </SheetClose>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-3">{footer}</div>}
      </SheetContent>
    </Sheet>
  )
}
