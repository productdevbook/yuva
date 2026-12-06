import { Trans } from "@lingui/react/macro"

import { Kbd } from "@/components/common/Kbd"
import { Button } from "@/components/ui/button"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"

export function Suggestion({
  m,
  ctx,
  onUse,
  onDiscard,
}: {
  m: Message
  ctx: ThreadContext
  onUse: () => void
  onDiscard: () => void
}) {
  const author = useAuthorName(m, ctx)
  return (
    <div className="flex flex-col gap-2 pb-3" data-testid="suggestion">
      <p className="m-0 text-caption text-muted-foreground">
        <Trans>Draft by {author}</Trans>
      </p>
      <p className="m-0 line-clamp-3 text-body whitespace-pre-wrap text-fg2" dir="auto">
        {m.body}
      </p>
      <span className="flex items-center gap-1">
        <Button variant="line" size="bar-tall" onClick={onUse} data-testid="suggestion-use">
          <Trans>Use this reply</Trans>
          <Kbd className="phone:hidden">Tab</Kbd>
        </Button>
        <Button variant="plain" size="bar-tall" onClick={onDiscard} data-testid="suggestion-discard">
          <Trans>Discard</Trans>
        </Button>
      </span>
    </div>
  )
}
