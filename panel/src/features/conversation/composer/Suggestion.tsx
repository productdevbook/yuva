import { Trans } from "@lingui/react/macro"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription } from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
import { DraftFacts } from "@/features/conversation/ai/AiFacts"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import type { Message } from "@/lib/api"
import { cn } from "@/lib/utils"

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
        <span className="flex items-center gap-2 text-muted-foreground">
          <Trans>Draft by {author}</Trans>
          {m.author.ai && (
            <Badge variant="outline">
              <Trans>AI</Trans>
            </Badge>
          )}
        </span>
        <ItemDescription dir="auto" className={cn(m.author.ai && "line-clamp-6 whitespace-pre-wrap")}>
          {m.body}
        </ItemDescription>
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
      <DraftFacts m={m} />
    </Item>
  )
}
