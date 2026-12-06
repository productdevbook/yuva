import "@/features/roadmap/i18n"

import { useLingui } from "@lingui/react/macro"
import { ArrowRightIcon } from "lucide-react"
import { useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { ThreadPage } from "@/features/discussions/ThreadPage"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useDiscussion } from "@/features/discussions/queries"
import { LinkedConversations } from "@/features/linked/LinkedConversations"
import { useGo } from "@/features/public/useGo"
import { IdeaAside } from "@/features/roadmap/IdeaAside"
import { useBoards } from "@/features/roadmap/queries"
import { MOVE_KEYS, useMove } from "@/features/roadmap/useMove"
import { useAddress } from "@/hooks/use-address"
import { useEnumText } from "@/lib/enums"
import { usePageActions } from "@/lib/pageActions"

export function IdeaPage() {
  const { t } = useLingui()
  const { ideaId = "" } = useParams()
  const { params, set } = useAddress()
  const { go } = useGo()
  const text = useEnumText()
  const boards = useBoards().data ?? []
  const idea = useDiscussion(ideaId).data?.discussion
  const board = boards.find((b) => b.id === idea?.board_id)
  const move = useMove(() => set({ offer: "reply" }))
  const label = t`Move to a stage`
  usePageActions({
    title: t`Roadmap`,
    actions: idea
      ? [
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
        onBack={() => go("/board")}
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
            <Button
              variant="outline"
              title={`${label} (${MOVE_KEYS.move})`}
              onClick={() => move.start({ ...d, stage }, stage)}
            >
              {text.stage[stage]}
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          )
        }
        aside={(d) => <IdeaAside idea={d} product={boards.length > 1 ? board?.name : undefined} />}
        after={({ id, title, inbox_id }) => {
          const inboxId = board?.inbox_id ?? inbox_id
          return (
            inboxId && (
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
            )
          )
        }}
      />
      {move.dialog}
    </>
  )
}
