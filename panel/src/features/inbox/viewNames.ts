import { useLingui } from "@lingui/react/macro"

import type { InboxView } from "@/features/inbox/address"

export function useViewNames(): Record<InboxView, string> {
  const { t } = useLingui()
  return {
    todo: t`To do`,
    waiting: t`Waiting`,
    snoozed: t({ message: "Snoozed", context: "mail folder" }),
    done: t`Done`,
    all: t`All`,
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
