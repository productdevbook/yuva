import type { Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export function isPersonal(inbox: Inbox | undefined) {
  return !!inbox && (!!inbox.owner_member_id || !!inbox.mailbox)
}

export function useFilterInboxes() {
  const { canManage, membership } = useSession()
  return (useInboxes().data ?? []).filter(
    (i) =>
      i.purpose === "mail" &&
      !i.mailbox?.orphaned &&
      (isPersonal(i) ? i.owner_member_id === membership.member_id : canManage)
  )
}
