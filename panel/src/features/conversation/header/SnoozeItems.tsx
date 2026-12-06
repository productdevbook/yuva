import { Trans } from "@lingui/react/macro"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { useSnoozeTimes } from "@/features/conversation/snooze"

export function SnoozeItems({ onCustom }: { onCustom: () => void }) {
  const { name, actions } = useCurrent()
  const times = useSnoozeTimes()
  const first = firstName(name)
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>
        <Trans>When should it come back?</Trans>
      </DropdownMenuLabel>
      {times.map((o) => (
        <DropdownMenuItem key={o.label} onClick={() => void actions.snooze(o.at, o.when)}>
          {o.label}
          {o.detail && <DropdownMenuShortcut>{o.detail}</DropdownMenuShortcut>}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem onClick={() => void actions.untilReply()}>
        <Trans>When {first} writes again</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onCustom}>
        <Trans>Pick a time…</Trans>
      </DropdownMenuItem>
    </DropdownMenuGroup>
  )
}
