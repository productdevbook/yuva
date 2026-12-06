import { LifeBuoyIcon } from "lucide-react"

import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import type { MessageCard } from "@/lib/api"

export function withoutCardLines(body: string, cards?: MessageCard[]) {
  if (!cards?.length) return body
  const lines = body.split("\n")
  while (lines.length > 0) {
    const last = lines[lines.length - 1]
    if (last.trim() === "" || cards.some((c) => last.includes(c.url))) lines.pop()
    else break
  }
  return lines.join("\n")
}

export function ArticleCards({ items }: { items?: MessageCard[] }) {
  return items?.map((card) => (
    <Item
      key={card.article_id}
      variant="outline"
      size="sm"
      className="max-w-sm"
      render={
        <a href={/^https?:\/\//i.test(card.url) ? card.url : undefined} target="_blank" rel="noreferrer noopener" />
      }
    >
      <ItemMedia>
        <LifeBuoyIcon className="size-4" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle dir="auto">{card.title}</ItemTitle>
        {card.excerpt && <ItemDescription dir="auto">{card.excerpt}</ItemDescription>}
      </ItemContent>
    </Item>
  ))
}
