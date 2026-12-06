import { readDraft, serialize, stateOf } from "@/features/designs/designer/autosave"
import type { DesignState } from "@/features/designs/designer/history"
import type { EmailDesign } from "@/lib/api"

export type Boot = { state: DesignState; base: number; conflict: EmailDesign | null }

export function bootState(initial: EmailDesign, ws: string): Boot {
  const server = stateOf(initial)
  const draft = readDraft(ws, initial.id)
  if (!draft || serialize(draft.state) === serialize(server))
    return { state: server, base: initial.version, conflict: null }
  return { state: draft.state, base: draft.base, conflict: draft.base === initial.version ? null : initial }
}
