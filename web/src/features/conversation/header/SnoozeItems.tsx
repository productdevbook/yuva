import { Trans } from "@lingui/react/macro"

import { MenuPopup } from "@/components/common/MenuPopup"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { useSnoozeTimes } from "@/features/conversation/snooze"

export default function SnoozeItems() {
  const { name, actions } = useCurrent()
  const times = useSnoozeTimes()
  const first = firstName(name)
  return (
    <MenuPopup align="end" className="w-70 max-w-viewport">
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>When should it come back?</Trans>
        </DropdownMenuLabel>
        {times.map((o) => (
          <DropdownMenuItem key={o.label} onClick={() => actions.snooze(o.at, o.when)}>
            <span className="flex-1">{o.label}</span>
            {o.detail && <DropdownMenuShortcut>{o.detail}</DropdownMenuShortcut>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onClick={actions.untilReply}>
          <Trans>When {first} writes again</Trans>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </MenuPopup>
  )
}
