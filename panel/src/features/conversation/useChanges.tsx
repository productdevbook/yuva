import { Trans, useLingui } from "@lingui/react/macro"

import { toast } from "@/lib/toast"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { useFollow } from "@/features/conversation/follow"
import {
  useMoveConversation,
  useRedactMessage,
  useTrashConversation,
  useUpdateConversation,
} from "@/features/conversation/queries"
import { useListActions, usePinnedIds } from "@/features/inbox/memberState"
import { spamDone } from "@/features/conversation/spamText"
import { useStar } from "@/features/inbox/star"
import type { Conversation, ConversationUpdate, Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export function useChanges(c: Conversation, onNext?: () => void) {
  const { t } = useLingui()
  const text = useEnumText()
  const errorText = useErrorText()
  const { membership, canManage } = useSession()
  const me = membership.member_id
  const inboxes = useInboxes().data ?? []
  const updater = useUpdateConversation(c.id)
  const mover = useMoveConversation(c.id)
  const trasher = useTrashConversation(c.id)
  const redactor = useRedactMessage()
  const lists = useListActions()
  const star = useStar()
  const follow = useFollow()
  const following = c.follower_ids.includes(me)
  const pinned = usePinnedIds().has(c.id)
  const [confirm, dialog] = useConfirm()
  const mail = c.inbox_purpose === "mail"
  const fail = (err: unknown) => toast(errorText(err))
  const undoOf = (
    body: ConversationUpdate
  ): { done: (spread: number) => string; revert: ConversationUpdate } | undefined => {
    if (body.priority) {
      const level = text.priority[body.priority]
      return { done: () => t`Priority set to ${level}`, revert: { priority: c.priority } }
    }
    if (body.labels) return { done: () => t`Labels changed`, revert: { labels: c.labels } }
    if (body.spam !== undefined) return { done: (spread) => spamDone(body.spam!, spread), revert: { spam: !body.spam } }
    if (body.status === "open" && (c.status === "closed" || c.status === "pending"))
      return { done: () => t`Conversation reopened`, revert: { status: c.status } }
    return undefined
  }
  const removable = (m: Message) =>
    !c.trashed_at &&
    !m.draft &&
    !m.redacted_at &&
    (m.kind === "message" || m.kind === "note") &&
    (canManage || (m.author.type === "member" && m.author.member_id === me))
  return {
    dialog,
    pinned,
    starred: !!c.starred,
    following,
    restoring: trasher.isPending,
    update: (body: ConversationUpdate) => {
      const undo = undoOf(body)
      updater.mutateAsync(body).then((updated) => {
        if (body.spam) onNext?.()
        if (undo) toast(undo.done(updated.spam_spread ?? 0), () => updater.mutateAsync(undo.revert).catch(fail))
      }, fail)
    },
    move: (inboxId: string) => {
      const from = c.inbox_id
      const to = inboxes.find((i) => i.id === inboxId)?.name ?? ""
      mover.mutateAsync(inboxId).then(() => toast(t`Moved to ${to}`, () => mover.mutateAsync(from).catch(fail)), fail)
    },
    pin: () => lists.pin(c.id, !pinned),
    star: () => star([c.id], !c.starred),
    follow: () => follow(c.id, !following),
    unread: () => lists.markUnread(c.id),
    restore: () =>
      trasher
        .mutateAsync(false)
        .then(() => toast(t`Restored from the Trash`, () => trasher.mutateAsync(true).catch(fail)), fail),
    trash: () =>
      confirm({
        title: mail ? <Trans>Move this mail to the Trash?</Trans> : <Trans>Move this conversation to the Trash?</Trans>,
        description: mail ? (
          <Trans>
            You can restore it from the Trash for 30 days, then it is deleted for good with its messages and files.
          </Trans>
        ) : (
          <Trans>
            It disappears for your team and for the customer. You can restore it from the Trash for 30 days, then it is
            deleted for good with its messages and files.
          </Trans>
        ),
        confirm: <Trans>Move to the Trash</Trans>,
        run: () =>
          trasher.mutateAsync(true).then(() => {
            toast(t`Moved to the Trash`, () => trasher.mutateAsync(false).catch(fail))
            onNext?.()
          }, fail),
      }),
    removable,
    remove: (m: Message) =>
      confirm({
        title: m.kind === "note" ? <Trans>Remove this note?</Trans> : <Trans>Remove this message?</Trans>,
        description:
          m.kind === "message" && m.direction === "out" && !!(m.email || m.delivery) ? (
            <Trans>
              Its text and files are deleted for good and the thread shows that you removed it. A sent e-mail cannot be
              taken back from the recipient's mailbox.
            </Trans>
          ) : (
            <Trans>Its text and files are deleted for good and the thread shows that you removed it.</Trans>
          ),
        confirm: <Trans>Remove</Trans>,
        run: () => redactor.mutate(m, { onSuccess: () => toast(t`Removed`), onError: fail }),
      }),
  }
}

export type Changes = ReturnType<typeof useChanges>
