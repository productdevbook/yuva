import { Trans } from "@lingui/react/macro"

import { MenuPopup } from "@/components/common/MenuPopup"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export default function NewItems({ onStart, onMail }: { onStart: () => void; onMail: () => void }) {
  return (
    <MenuPopup align="end" className="min-w-48">
      <DropdownMenuItem onClick={onMail} data-testid="new-mail">
        <Trans>New mail</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onStart} data-testid="new-conversation">
        <Trans>New conversation</Trans>
      </DropdownMenuItem>
    </MenuPopup>
  )
}
