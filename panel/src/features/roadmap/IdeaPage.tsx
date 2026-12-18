import "@/features/roadmap/i18n"

import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, GitMergeIcon } from "lucide-react"
import { useState } from "react"
import { Link, useRoute } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { ThreadPage } from "@/features/discussions/ThreadPage"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useDiscussion } from "@/features/discussions/queries"
import { useAuthorName } from "@/features/discussions/text"
import { LinkedConversations } from "@/features/linked/LinkedConversations"
import { Callout } from "@/features/public/Callout"
import { MergeIdea } from "@/features/roadmap/MergeIdea"
import { OpenButton } from "@/features/public/OpenButton"
import { useGo } from "@/features/public/useGo"
import { IdeaAside, StageBadge } from "@/features/roadmap/IdeaAside"
import { useBoards } from "@/features/roadmap/queries"
import { MOVE_KEYS, useMove } from "@/features/roadmap/useMove"
import { useAddress } from "@/hooks/use-address"
import { formatDate } from "@/lib/format"
import { useAltKey } from "@/hooks/use-alt-key"
import { useSession } from "@/lib/session"
import { alt } from "@/lib/shortcuts"
import { usePageActions } from "@/lib/pageActions"

export function IdeaPage() {
  const { t, i18n } = useLingui()
  const { ideaId } = useRoute("board-ideas-ideaId").params
  const { params, set } = useAddress()
  const { go } = useGo()
  const nameOf = useAuthorName()
  const boards = useBoards().data ?? []
  const idea = useDiscussion(ideaId).data?.discussion
  const board = boards.find((b) => b.id === idea?.board_id)
  const move = useMove(() => set({ offer: "reply" }))
  const { canManage } = useSession()
  const [merging, setMerging] = useState(false)
  const mayMerge = canManage && !!idea?.stage && !idea.merged_into_id
  const target = useDiscussion(idea?.merged_into_id ?? "").data?.discussion
  const targetName = target?.title ?? t`the idea it was merged into`
  useAltKey("KeyM", () => mayMerge && setMerging(true))
  const label = t`Move to a stage`
  usePageActions({
    title: t`Roadmap`,
    actions: idea
      ? [
          ...(mayMerge
            ? [{ id: "idea-merge", label: t`Merge into another idea`, keys: `${alt} m`, run: () => setMerging(true) }]
            : []),
          {
            id: "idea-move",
            label,
            keys: MOVE_KEYS.move,
            run: () => move.start(idea, idea.stage ?? "ideas"),
          },
          {
            id: "idea-forward",
            label: t`Move the idea to the next stage`,
            keys: MOVE_KEYS.forward,
            run: () => move.shift(idea, 1),
          },
          {
            id: "idea-back",
            label: t`Move the idea to the previous stage`,
            keys: MOVE_KEYS.back,
            run: () => move.shift(idea, -1),
          },
        ]
      : [],
  })
  return (
    <>
      <ThreadPage
        key={ideaId}
        id={ideaId}
        from={t`Roadmap`}
        place="/board"
        onBack={() => go("/board")}
        badges={(d) => d.stage && <StageBadge stage={d.stage} />}
        meta={(d) => {
          const name = nameOf(d.author)
          const date = formatDate(d.created_at, i18n.locale)
          return (
            <>
              <span>
                <Trans>
                  <span className="font-medium text-foreground">{name}</span> suggested it on {date}
                </Trans>
              </span>
              <span>
                <Plural value={d.votes} one="# vote" other="# votes" />
              </span>
              <span>
                <Plural value={d.linked_count ?? 0} one="# linked feedback" other="# linked feedback" />
              </span>
              <span>
                <Plural value={d.reply_count} one="# comment" other="# comments" />
              </span>
            </>
          )
        }}
        view={(d) =>
          board?.public && d.state === "published"
            ? [
                {
                  id: "idea-view",
                  label: t`View on the public board`,
                  keys: THREAD_KEYS.page,
                  run: () => void window.open(`${board.url}/ideas/${d.id}`, "_blank", "noopener,noreferrer"),
                },
              ]
            : []
        }
        buttons={({ stage, ...d }) =>
          stage && (
            <>
              {board?.public && d.state === "published" && (
                <OpenButton href={`${board.url}/ideas/${d.id}`} className="max-sm:hidden">
                  <Trans>View on the board</Trans>
                </OpenButton>
              )}
              <Button
                variant="outline"
                title={`${label} (${MOVE_KEYS.move})`}
                onClick={() => move.start({ ...d, stage }, stage)}
              >
                <Trans>Move to a stage</Trans>
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </>
          )
        }
        aside={(d) => <IdeaAside idea={d} board={board} />}
        before={({ id, title, inbox_id, merged_into_id }) => {
          const inboxId = board?.inbox_id ?? inbox_id
          return (
            <>
              {merged_into_id && (
                <Callout tone="plain" icon={<GitMergeIcon />} title={<Trans>This idea was merged</Trans>}>
                  <Trans>
                    It is hidden and takes no changes. Continue in{" "}
                    <Link className="underline" to={`/board/ideas/${merged_into_id}`}>
                      {targetName}
                    </Link>
                    .
                  </Trans>
                </Callout>
              )}
              {inboxId && (
                <LinkedConversations
                  subject={{ kind: "idea", id }}
                  inboxId={inboxId}
                  offer={
                    params.get("offer") === "reply"
                      ? t`Good news: “${title}” has shipped. Thank you for asking for it.`
                      : undefined
                  }
                  onOffered={() => set({ offer: "" })}
                />
              )}
            </>
          )
        }}
      />
      {move.dialog}
      {merging && idea && (
        <MergeIdea idea={idea} onClose={() => setMerging(false)} onMerged={(x) => go(`/board/ideas/${x.id}`)} />
      )}
    </>
  )
}
