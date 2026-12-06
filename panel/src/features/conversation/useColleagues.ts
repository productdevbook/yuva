import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { readDraft } from "@/features/conversation/drafts"
import type { ConversationActions } from "@/features/conversation/actions"
import type { Conversation, Message } from "@/lib/api"
import { useViewers } from "@/lib/presence"
import { useSession } from "@/lib/session"
import { useTyping } from "@/lib/typing"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useColleagues(
  c: Conversation,
  items: Message[],
  loaded: boolean,
  actions: ConversationActions,
  onReply: () => void
) {
  const { t } = useLingui()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const typists = useTyping(c.id)
  const viewers = useViewers(c.id)
  const [settled, setSettled] = useState<string | null>(null)
  const [beatenBy, setBeatenBy] = useState<string | null>(null)
  const [seen, setSeen] = useState<{ items: Message[]; ids: Set<string> } | null>(null)
  const nameOf = (id?: string) => {
    const m = id ? members.get(id) : undefined
    return m ? memberName(m) : t`A teammate`
  }
  if (loaded && seen?.items !== items) {
    const ids = new Set(seen?.ids)
    for (const m of items) {
      if (ids.has(m.id)) continue
      ids.add(m.id)
      const by = m.sent_by ?? m.author
      if (!seen || m.kind !== "message" || m.direction !== "out" || m.draft || by.member_id === me) continue
      if (readDraft(c.id).body.trim()) setBeatenBy(by.type === "bot" ? by.name || t`Bot` : nameOf(by.member_id))
    }
    setSeen({ items, ids })
  }
  const typing = typists.find((a) => a.type === "member" && a.member_id !== me)
  const id = typing?.member_id ?? viewers[0]
  const here = (!!typing || !!viewers[0]) && settled !== (id ?? "") && c.status === "open"
  const claim = () => {
    setSettled(id ?? "")
    if (c.assignee_id !== me) void actions.claim()
    onReply()
  }
  const leave = () => {
    const m = id ? members.get(id) : undefined
    if (!m) return
    setSettled(m.id)
    actions.hand(m, "")
  }
  return {
    contactTyping: typists.some((a) => a.type === "contact"),
    beatenBy,
    mate: here ? { name: typing?.name || nameOf(id), typing: !!typing } : undefined,
    claim,
    leave,
  }
}

export type Colleagues = ReturnType<typeof useColleagues>
