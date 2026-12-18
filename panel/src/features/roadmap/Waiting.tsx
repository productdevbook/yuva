import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, LightbulbIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { openingPost } from "@/features/discussions/posts"
import { useAuthorName } from "@/features/discussions/text"
import { useModeration } from "@/features/discussions/useModeration"
import { MoreButton } from "@/features/inbox/MoreButton"
import { Box } from "@/features/public/Box"
import { useGo } from "@/features/public/useGo"
import { ideasIn, useIdeas, type Board } from "@/features/roadmap/queries"
import { formatRelative } from "@/lib/format"

export function Waiting({ boards }: { boards: Board[] }) {
  const { i18n } = useLingui()
  const { at } = useGo()
  const nameOf = useAuthorName()
  const list = useIdeas({ board_id: boards.length === 1 ? boards[0].id : undefined, state: "pending" })
  const moderation = useModeration()
  const ideas = ideasIn(list, boards)
  if (ideas.length === 0) return null
  return (
    <Box
      icon={<LightbulbIcon className="text-warn" />}
      title={<Trans>Suggestions waiting for approval</Trans>}
      count={ideas.length}
      side={<Trans>Once you approve a reader, their next suggestions appear at once</Trans>}
    >
      <ul className="flex flex-col divide-y">
        {ideas.map((d) => {
          const name = nameOf(d.author)
          return (
            <li key={d.id} className="relative flex items-start gap-3 px-4 py-3 text-sm max-sm:flex-wrap">
              <PersonAvatar name={name} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <Link
                    to={at(`/board/ideas/${d.id}`)}
                    dir="auto"
                    className="font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                  >
                    {d.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {name} · {formatRelative(d.created_at, i18n.locale)}
                  </span>
                </span>
                {d.body && (
                  <span className="line-clamp-2 text-muted-foreground" dir="auto">
                    “{d.body}”
                  </span>
                )}
              </span>
              <span className="relative z-1 flex shrink-0 gap-2 max-sm:ms-9">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={moderation.busy}
                  onClick={() => moderation.act(openingPost(d), "hidden")}
                >
                  <Trans>Hide</Trans>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={moderation.busy}
                  onClick={() => moderation.act(openingPost(d), "published")}
                >
                  <CheckIcon data-icon="inline-start" />
                  <Trans>Approve</Trans>
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
      <MoreButton query={list} />
      {moderation.dialog}
    </Box>
  )
}
