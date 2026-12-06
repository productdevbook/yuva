import { Trans } from "@lingui/react/macro"

import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut } from "@/components/ui/dropdown-menu"
import { mod } from "@/lib/shortcuts"

export function SendItems({
  feedback,
  onDone,
  later,
}: {
  feedback: boolean
  onDone: () => void
  later: React.ReactNode
}) {
  return (
    <>
      <DropdownMenuItem onClick={onDone}>
        {feedback ? <Trans>Reply and resolve</Trans> : <Trans>Send and done</Trans>}
        <DropdownMenuShortcut>{`${mod}↵`}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {later && (
        <>
          <DropdownMenuSeparator />
          {later}
        </>
      )}
    </>
  )
}
