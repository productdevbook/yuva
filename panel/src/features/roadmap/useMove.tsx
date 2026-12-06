import { useState } from "react"

import { useGo } from "@/features/public/useGo"
import { MoveDialog } from "@/features/roadmap/MoveDialog"
import type { Discussion, IdeaStage } from "@/lib/api"
import { IDEA_STAGES } from "@/lib/enums"

export const MOVE_KEYS = { move: "m", back: "[", forward: "]" } as const

export function useMove(onShipped?: () => void) {
  const { go } = useGo()
  const [move, setMove] = useState<{ idea: Discussion; to: IdeaStage }>()
  const start = (idea: Discussion, to: IdeaStage) => setMove({ idea, to })
  return {
    start,
    shift: (idea: Discussion, by: 1 | -1) => {
      const to = idea.stage && IDEA_STAGES[IDEA_STAGES.indexOf(idea.stage) + by]
      if (to) start(idea, to)
    },
    dialog: move && (
      <MoveDialog
        idea={move.idea}
        to={move.to}
        onClose={() => setMove(undefined)}
        onMoved={(to) => {
          setMove(undefined)
          if (to !== "shipped" || !move.idea.linked_count) return
          if (onShipped) onShipped()
          else go(`/board/ideas/${move.idea.id}`, { offer: "reply" })
        }}
      />
    ),
  }
}
