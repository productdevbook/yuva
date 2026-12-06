import { useLingui } from "@lingui/react/macro"
import { EllipsisIcon, ReplyAllIcon, ReplyIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/common/MenuButton"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { LetterActions } from "@/features/conversation/messages/MessageItems"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

const load = () => import("@/features/conversation/messages/MessageItems")
const MessageItems = lazy(load)

export function MessageMenu({
  m,
  ctx,
  several,
  className,
  letter,
}: {
  m: Message
  ctx: ThreadContext
  several?: boolean
  className?: string
  letter?: LetterActions
}) {
  const { t } = useLingui()
  return (
    <span
      className={cn(
        "flex shrink-0 items-center opacity-0 group-focus-within/message:opacity-100 group-hover/message:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100",
        className
      )}
      data-testid="message-actions"
    >
      {ctx.onReply && (
        <Button
          variant="faint"
          size="icon-xs"
          onClick={() => ctx.onReply?.(m, false)}
          aria-label={t`Reply`}
          title={t`Reply (${SHORTCUTS.reply})`}
          data-testid="message-reply"
        >
          <ReplyIcon className="rtl:-scale-x-100" />
        </Button>
      )}
      {ctx.onReply && several && (
        <Button
          variant="faint"
          size="icon-xs"
          onClick={() => ctx.onReply?.(m, true)}
          aria-label={t`Reply all`}
          title={t`Reply all (${SHORTCUTS.replyAll})`}
          data-testid="message-reply-all"
        >
          <ReplyAllIcon className="rtl:-scale-x-100" />
        </Button>
      )}
      <MenuButton
        load={load}
        menu={<MessageItems m={m} ctx={ctx} letter={letter} />}
        variant="faint"
        size="icon-xs"
        aria-label={t`More actions`}
        title={t`More actions`}
        data-testid="message-menu"
      >
        <EllipsisIcon />
      </MenuButton>
    </span>
  )
}
