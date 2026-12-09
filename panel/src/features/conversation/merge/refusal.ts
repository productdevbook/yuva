import { useLingui } from "@lingui/react/macro"

import type { Conversation } from "@/lib/api"

export type Refusal = "inbox_mismatch" | "contact_mismatch" | "channel_mismatch" | "not_mergeable" | "forbidden"

export function refusalOf(all: Conversation[]): Refusal | undefined {
  const [a] = all
  if (!a) return undefined
  if (all.some((x) => x.trashed_at || x.spam)) return "not_mergeable"
  if (all.some((x) => x.inbox_id !== a.inbox_id)) return "inbox_mismatch"
  if (all.some((x) => x.contact_id !== a.contact_id)) return "contact_mismatch"
  if (all.some((x) => x.channel_id !== a.channel_id || x.channel_kind !== a.channel_kind)) return "channel_mismatch"
  if (all.some((x) => x.kind !== a.kind)) return "not_mergeable"
  return undefined
}

export function useRefusalText() {
  const { t } = useLingui()
  return (code: string | undefined) =>
    ({
      inbox_mismatch: t`They are in different inboxes. Move them into one inbox first, then merge.`,
      contact_mismatch: t`They belong to different contacts. Only one contact's conversations merge; merge the contacts first if they are the same person.`,
      channel_mismatch: t`They came in through different channels or addresses. They stay apart so that replies keep their sender.`,
      not_mergeable: t`One of them is in the Trash or spam, is an unsent new e-mail, or is of another kind. Feedback merges only with feedback.`,
      forbidden: t`Only the owner of this personal mailbox can merge its conversations.`,
    })[code ?? ""]
}
