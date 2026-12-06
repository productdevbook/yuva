import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription } from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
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
    <Item variant="outline" size="sm">
      <ItemContent>
        <span className="text-muted-foreground">
          <Trans>Draft by {author}</Trans>
        </span>
        <ItemDescription dir="auto">{m.body}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button variant="ghost" size="sm" onClick={onDiscard}>
          <Trans>Discard</Trans>
        </Button>
        <Button variant="outline" size="sm" onClick={onUse}>
          <Trans>Use this reply</Trans>
          <Kbd data-icon="inline-end" className="pointer-coarse:hidden">
            Tab
          </Kbd>
        </Button>
      </ItemActions>
    </Item>
  )
}
