import { useLingui } from "@lingui/react/macro"

import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { useInboxes } from "@/lib/workspace"

export function useViewNames(): Record<InboxView, string> {
  const { t } = useLingui()
  return {
    todo: t`To do`,
    waiting: t`Waiting`,
    snoozed: t({ message: "Snoozed", context: "mail folder" }),
    done: t`Done`,
    all: t`All`,
    ai: t`AI agent`,
    automatic: t`Automatic mail`,
    mentions: t`Mentions`,
    suggested: t`Suggested replies`,
    starred: t({ message: "Starred", context: "mail folder" }),
    sent: t({ message: "Sent", context: "mail folder" }),
    drafts: t`Drafts`,
    scheduled: t({ message: "Scheduled", context: "mail folder" }),
    spam: t`Spam`,
    trash: t`Trash`,
  }
}

export function useListName({ saved, assignee, view, inbox }: InboxAddress) {
  const { t } = useLingui()
  const names = useViewNames()
  const mailbox = useInboxes().data?.find((i) => i.id === inbox)?.name
  if (saved) return saved.view?.name
  if (assignee === "me") return t`Assigned to you`
  return mailbox ? t`Automatic mail in ${mailbox}` : names[view]
}
