import { useMemo } from "react"

import type { CannedReply, Macro } from "@/lib/api"
import { useCannedReplies, useMacros } from "@/lib/workspace"

export type ReplyChoice =
  | { kind: "canned"; id: string; shortcut: string; title: string; body: string }
  | { kind: "macro"; id: string; shortcut: string; title: string; body?: string; macro: Macro }

export function useReplyChoices(): ReplyChoice[] {
  const canned = useCannedReplies().data
  const macros = useMacros().data
  return useMemo(
    () => [
      ...(canned ?? []).map((r: CannedReply): ReplyChoice => ({ kind: "canned", ...r })),
      ...(macros ?? []).map((m): ReplyChoice => ({
        kind: "macro",
        id: m.id,
        shortcut: m.shortcut,
        title: m.name,
        body: m.body,
        macro: m,
      })),
    ],
    [canned, macros]
  )
}
