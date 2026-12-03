import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { Button } from "@/components/ui/button"
import { boardLink, ideaLink, useScopeIdeas } from "@/features/roadmap/queries"
import { STAGE_DOT } from "@/features/roadmap/stages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { IdeaStage, Inbox, RoadmapBoard } from "@/lib/api"
import { cn } from "@/lib/utils"

export function stageTo(all: boolean, boardId: string | undefined, stage?: IdeaStage) {
  const base = all || !boardId ? "/board" : boardLink(boardId)
  return stage ? `${base}${base.includes("?") ? "&" : "?"}stage=${stage}` : base
}

export function StageList({
  boards,
  stage,
  all,
  inboxes,
  active,
}: {
  boards: RoadmapBoard[]
  stage: IdeaStage
  all: boolean
  inboxes: Map<string, Inbox>
  active: boolean
}) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const scope = boards.length === 1 ? boards[0].id : undefined
  const ids = new Set(boards.map((b) => b.id))
  const list = useScopeIdeas(scope, { stage, state: "published" })
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => !!i.board_id && ids.has(i.board_id))
  const inboxOf = new Map(boards.map((b) => [b.id, inboxes.get(b.inbox_id)]))
  const fmt = new Intl.NumberFormat(i18n.locale)
  const [cursor, setCursor] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)
  const open = (n: number) => {
    const idea = items[n]
    if (idea) navigate(ideaLink(idea.board_id ?? "", idea.id, all))
  }
  const down = () => setCursor((n) => Math.min(items.length - 1, n + 1))
  const up = () => setCursor((n) => Math.max(0, n - 1))
  useHotkeys(
    { j: down, k: up, ArrowDown: down, ArrowUp: up, ...(cursor >= 0 ? { Enter: () => open(cursor) } : {}) },
    active
  )
  useEffect(() => {
    if (cursor >= 0)
      ref.current?.querySelectorAll("[data-testid=idea-row]")[cursor]?.scrollIntoView({ block: "nearest" })
  }, [cursor])
  if (list.isPending)
    return (
      <div aria-busy>
        <ListSkeleton />
      </div>
    )
  if (items.length === 0)
    return (
      <EmptyView
        testId="stage-empty"
        title={stage === "ideas" ? <Trans>No ideas yet. New ones land here.</Trans> : <Trans>Nothing here yet.</Trans>}
        text={list.error ? <ErrorLine error={list.error} /> : undefined}
      />
    )
  return (
    <div ref={ref} className="flex flex-col">
      <ul className="m-0 flex list-none flex-col p-0" data-testid="stage-column">
        {items.map((idea, n) => {
          const votes = fmt.format(idea.votes)
          const linked = idea.linked_count ?? 0
          const inbox = boards.length > 1 && idea.board_id ? inboxOf.get(idea.board_id) : undefined
          return (
            <ListRow
              key={idea.id}
              onClick={() => open(n)}
              rowId={idea.id}
              cursor={n === cursor}
              testId="idea-row"
              icon={<span aria-hidden className={cn("size-1.75 rounded-full", STAGE_DOT[stage])} />}
              identifier={
                <span title={t`${votes} votes`}>
                  <span aria-hidden>▲ </span>
                  {votes}
                </span>
              }
              title={<span data-idea-id={idea.id}>{idea.title}</span>}
              secondary={inbox?.name}
              meta={
                <span className={cn("inline-flex items-center gap-1", linked > 0 && "text-brand")}>
                  <MessageSquareIcon className="size-3.5" aria-hidden />
                  <Plural value={linked} one="# feedback" other="# feedback" />
                </span>
              }
            />
          )
        })}
      </ul>
      {list.hasNextPage && (
        <div className="px-4 py-3">
          <Button
            variant="line"
            size="bar"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
    </div>
  )
}
