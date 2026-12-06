import { Trans } from "@lingui/react/macro"

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

export function DetailsSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="w-90 max-w-viewport overflow-y-auto phone:inset-x-0 phone:top-auto phone:bottom-0 phone:h-vh-90 phone:w-full phone:rounded-t-2xl phone:border-s-0 phone:border-t"
        data-testid="details"
      >
        <SheetTitle className="sr-only">
          <Trans>Details</Trans>
        </SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  )
}
