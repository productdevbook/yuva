import { useLingui } from "@lingui/react/macro"

import { useViewers } from "@/lib/presence"
import { useSession } from "@/lib/session"
import { useTyping } from "@/lib/typing"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useWatchers(conversationId: string) {
  const { t } = useLingui()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const viewers = useViewers(conversationId)
  const typing = useTyping(conversationId).flatMap((a) =>
    a.type === "member" && a.member_id && a.member_id !== me ? [a.member_id] : []
  )
  return [...new Set([...typing, ...viewers])].map((id) => {
    const m = members.get(id)
    return { id, name: m ? memberName(m) : t`A teammate`, typing: typing.includes(id) }
  })
}
