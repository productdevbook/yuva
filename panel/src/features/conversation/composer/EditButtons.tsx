import { Trans } from "@lingui/react/macro"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useLaterTime } from "@/components/useLaterTime"
import type { Reply } from "@/features/conversation/composer/useReply"

export function EditButtons({ reply }: { reply: Reply }) {
  const { editing, leaveEdit, saveEdit, problem } = reply
  const later = useLaterTime({
    title: <Trans>Change the time</Trans>,
    confirm: <Trans>Save and reschedule</Trans>,
    initial: editing?.scheduled_at ? new Date(editing.scheduled_at) : undefined,
    onPick: saveEdit,
  })
  return (
    <>
      <Button variant="ghost" size="sm" onClick={leaveEdit}>
        <Trans>Cancel</Trans>
      </Button>
      <MenuButton
        side="top"
        align="end"
        className="w-64"
        button={
          <Button variant="outline" size="sm">
            <Trans>Change time</Trans>
          </Button>
        }
      >
        {later.items}
      </MenuButton>
      <Button size="sm" disabled={!!problem} onClick={() => saveEdit()}>
        <Trans>Save</Trans>
      </Button>
      {later.dialog}
    </>
  )
}
