import { useMemo } from "react"

import { useCurrent } from "@/features/conversation/current"
import { firstName } from "@/features/conversation/firstName"
import type { CannedReply, Macro, SavedFile } from "@/lib/api"
import { offeredIn } from "@/lib/offered"
import { useSession } from "@/lib/session"
import { useCannedReplies, useMacros, useMemberMap } from "@/lib/workspace"

export type ReplyChoice =
  | { kind: "canned"; id: string; shortcut: string; title: string; body: string; files: SavedFile[] }
  | { kind: "macro"; id: string; shortcut: string; title: string; body?: string; macro: Macro }

export function useReplyChoices(inboxId: string): ReplyChoice[] {
  const canned = useCannedReplies().data
  const macros = useMacros().data
  return useMemo(
    () => [
      ...(canned ?? [])
        .filter((r) => offeredIn(r, inboxId))
        .map((r: CannedReply): ReplyChoice => ({ kind: "canned", ...r })),
      ...(macros ?? [])
        .filter((m) => offeredIn(m, inboxId))
        .map((m): ReplyChoice => ({
          kind: "macro",
          id: m.id,
          shortcut: m.shortcut,
          title: m.name,
          body: m.body,
          macro: m,
        })),
    ],
    [canned, macros, inboxId]
  )
}

export function useFillVariables() {
  const { c, contact, inbox } = useCurrent()
  const me = useSession().membership.member_id
  const member = useMemberMap().get(me)
  const contactName = contact?.name.trim() ?? ""
  const mine = member?.name.trim() ?? ""
  const values: Record<string, string> = {
    "contact.name": contactName,
    "contact.first_name": contactName ? firstName(contactName) : "",
    "member.name": mine,
    "member.first_name": mine ? firstName(mine) : "",
    "inbox.name": inbox?.name ?? "",
    "conversation.number": String(c.number),
  }
  return (body: string) => body.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (all, key: string) => values[key] ?? all)
}
