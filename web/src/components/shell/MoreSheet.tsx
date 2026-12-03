import { useLingui } from "@lingui/react/macro"

import { AppSidebar } from "@/components/shell/AppSidebar"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

export function MoreSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  const close = () => onOpenChange(false)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-full border-0 bg-sidebar pt-12 pb-safe" data-testid="more-sheet">
        <SheetTitle className="sr-only">{t`More`}</SheetTitle>
        <AppSidebar onNavigate={close} className="h-full w-full" />
      </SheetContent>
    </Sheet>
  )
}
