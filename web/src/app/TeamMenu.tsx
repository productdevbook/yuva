import { useLingui } from "@lingui/react/macro"

import { useConversations } from "@/features/inbox/queries"
import type { Member } from "@/lib/api"
import { useAllViewers } from "@/lib/presence"
import { useAllTyping } from "@/lib/typing"

function useConversationName() {
  const { t } = useLingui()
  const open = useConversations({ status: ["open"] })
  const items = open.data?.pages.flatMap((p) => p.items) ?? []
  return (id: string) => {
    const c = items.find((x) => x.id === id)
    return c ? c.contact.name || c.contact.email || t`Unnamed contact` : t`another conversation`
  }
}

function useMemberActivity() {
  const viewers = useAllViewers()
  const typing = useAllTyping()
  return (m: Member) => {
    for (const [conversationId, authors] of typing) {
      if (authors.some((a) => a.type === "member" && a.member_id === m.id)) return { conversationId, typing: true }
    }
    for (const [conversationId, ids] of viewers) if (ids.includes(m.id)) return { conversationId, typing: false }
    return null
  }
}

export function useMemberStatus() {
  const { t } = useLingui()
  const activity = useMemberActivity()
  const label = useConversationName()
  return (m: Member) => {
    const away = m.availability === "away"
    const a = activity(m)
    const where = a ? label(a.conversationId) : ""
    const text = away
      ? t`Away`
      : !m.online
        ? t`Offline`
        : a
          ? a.typing
            ? t`Typing · ${where}`
            : t`Looking at ${where}`
          : t`Online`
    return { text, conversationId: a && m.online && !away ? a.conversationId : undefined }
  }
}

export function byPresence(a: Member, b: Member) {
  return Number(b.online && b.availability === "auto") - Number(a.online && a.availability === "auto")
}
