import { useLingui } from "@lingui/react/macro"

import type { Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

type Folder = "inbox" | "starred" | "snoozed" | "sent" | "drafts" | "scheduled" | "archive" | "trash"

export const FOLDERS: Folder[] = ["inbox", "starred", "snoozed", "sent", "drafts", "scheduled", "archive", "trash"]

export function useFolderLabels(): Record<Folder, string> {
  const { t } = useLingui()
  return {
    inbox: t({ message: "Inbox", context: "mail folder" }),
    starred: t({ message: "Starred", context: "mail folder" }),
    snoozed: t({ message: "Snoozed", context: "mail folder" }),
    sent: t({ message: "Sent", context: "mail folder" }),
    drafts: t({ message: "Drafts", context: "mail folder" }),
    scheduled: t({ message: "Scheduled", context: "mail folder" }),
    archive: t({ message: "Archive", context: "mail folder" }),
    trash: t({ message: "Trash", context: "mail folder" }),
  }
}

export function isPersonal(inbox: Inbox | undefined) {
  return !!inbox && (!!inbox.owner_member_id || !!inbox.mailbox)
}

function useMailInboxes() {
  return (useInboxes().data ?? []).filter((i) => i.purpose === "mail")
}

export function useFilterInboxes() {
  const { canManage, membership } = useSession()
  return useMailInboxes().filter(
    (i) => !i.mailbox?.orphaned && (isPersonal(i) ? i.owner_member_id === membership.member_id : canManage)
  )
}

export function useFilterAccess(box: string) {
  return useFilterInboxes().some((i) => i.id === box)
}
