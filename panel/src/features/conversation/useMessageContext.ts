import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { toast } from "@/lib/toast"
import { useErrorText } from "@/lib/errors"
import type { Composer } from "@/features/conversation/composer/handle"
import type { Current } from "@/features/conversation/current"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { quoteOf } from "@/features/conversation/messages/quote"
import { useDraftActions, useParticipants } from "@/features/conversation/queries"
import { useOwnAddress } from "@/features/conversation/ownAddress"
import type { Find } from "@/features/conversation/useFind"
import type { ThreadData } from "@/features/conversation/useThread"
import type { Message } from "@/lib/api"
import { useInboxes, useLabels, useMemberMap } from "@/lib/workspace"

export function useMessageContext({
  current: { c, contact, editable, actions, changes },
  thread,
  composer,
  find,
  expandQuoted,
  onForward,
  onSplit,
  onUnsubscribe,
}: {
  current: Current
  thread: ThreadData
  composer: Composer
  find: Find
  expandQuoted: boolean
  onForward: (messageId: string) => void
  onSplit?: (messageId: string) => void
  onUnsubscribe: (messageId: string) => void
}) {
  const { t } = useLingui()
  const [imagesShown] = useState(() => new Set<string>())
  const errorText = useErrorText()
  const members = useMemberMap()
  const labels = useLabels().data ?? []
  const inboxes = useInboxes().data ?? []
  const participants = useParticipants(c.id, c.channel_kind === "email").data?.items
  const drafts = useDraftActions()
  const isOwnAddress = useOwnAddress()
  const edit = (m: Message) => composer.call((h) => h.edit(m))
  const cancelSchedule = (m: Message) =>
    drafts.unschedule.mutate(m, {
      onSuccess: (draft) => {
        composer.call((h) => h.adopt(draft))
        toast(t`Schedule cancelled`)
      },
      onError: (err) => toast(errorText(err)),
    })
  const ctx: ThreadContext = {
    members,
    contact,
    participants,
    labels,
    inboxes,
    subject: c.subject,
    feedback: c.kind === "feedback",
    expandQuoted,
    imagesShown,
    inboxId: c.inbox_id,
    isOwnAddress,
    contactReadAt: c.last_read_by_contact_at,
    find: find.mark,
    ...(editable && {
      onQuote: (m) => composer.call((h) => h.quote(quoteOf(m.body))),
      onForward:
        c.inbox_purpose === "mail"
          ? undefined
          : (m, to) => {
              const label = to.name || to.email
              actions.note(`@${label}\n${quoteOf(m.body)}`, [], [to.id]).then(
                () => toast(t`Forwarded to ${label} as a note`),
                (err) => toast(errorText(err))
              )
            },
      onForwardMail: (m) => onForward(m.id),
      onSplit: onSplit && ((m) => onSplit(m.id)),
      onReply: thread.emailTo ? (m, all) => composer.call((h) => h.replyAll(all, m)) : undefined,
      onUnsubscribe: (m) => onUnsubscribe(m.id),
      onRemove: changes.remove,
      canRemove: changes.removable,
      onEditDraft: edit,
      onCancelSchedule: cancelSchedule,
    }),
  }
  return { ctx, edit, cancelSchedule }
}
