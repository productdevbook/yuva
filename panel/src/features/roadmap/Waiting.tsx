import { Trans } from "@lingui/react/macro"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { openingPost } from "@/features/discussions/posts"
import { useAuthorName } from "@/features/discussions/text"
import { useModeration } from "@/features/discussions/useModeration"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useGo } from "@/features/public/useGo"
import { ideasIn, useIdeas, type Board } from "@/features/roadmap/queries"

export function Waiting({ boards }: { boards: Board[] }) {
  const { at } = useGo()
  const nameOf = useAuthorName()
  const list = useIdeas({ board_id: boards.length === 1 ? boards[0].id : undefined, state: "pending" })
  const moderation = useModeration()
  const ideas = ideasIn(list, boards)
  if (ideas.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">
        <Trans>Suggested by readers</Trans>
      </h2>
      <ItemGroup className="gap-2!">
        {ideas.map((d) => {
          const name = nameOf(d.author)
          return (
            <Item key={d.id} size="sm" variant="outline" role="listitem" className="relative">
              <ItemContent className="min-w-0">
                <ItemTitle>
                  <Link to={at(`/board/ideas/${d.id}`)} dir="auto" className="after:absolute after:inset-0">
                    {d.title}
                  </Link>
                </ItemTitle>
                <ItemDescription>{[name, d.body].join(" · ")}</ItemDescription>
              </ItemContent>
              <ItemActions className="relative z-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={moderation.busy}
                  onClick={() => moderation.act(openingPost(d), "published")}
                >
                  <Trans>Approve</Trans>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={moderation.busy}
                  onClick={() => moderation.act(openingPost(d), "hidden")}
                >
                  <Trans>Hide</Trans>
                </Button>
              </ItemActions>
            </Item>
          )
        })}
      </ItemGroup>
      <MoreButton query={list} />
      {moderation.dialog}
    </section>
  )
}
