import type { Inbox } from "@/lib/api"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useMailboxOwner() {
  const members = useMemberMap()
  return (inbox: Inbox) => {
    const owner = inbox.owner_member_id ? members.get(inbox.owner_member_id) : undefined
    return owner && memberName(owner)
  }
}
