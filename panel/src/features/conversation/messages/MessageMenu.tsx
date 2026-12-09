import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { LetterActions } from "@/features/conversation/messages/MessageItems"
import type { Message } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const MessageItems = lazy(() =>
  import("@/features/conversation/messages/MessageItems").then((m) => ({ default: m.MessageItems }))
)

export function MessageMenu(props: { m: Message; ctx: ThreadContext; letter?: LetterActions }) {
  const { t } = useLingui()
  return (
    <MenuButton
      align="end"
      className="w-64"
      button={
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t`More actions`}
          className="shrink-0 opacity-0 group-focus-within/message:opacity-100 group-hover/message:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
        >
          <EllipsisIcon />
        </Button>
      }
    >
      <MessageItems {...props} />
    </MenuButton>
  )
}
