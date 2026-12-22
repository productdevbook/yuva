import { useLingui } from "@lingui/react/macro"

import type { Composer } from "@/features/conversation/composer/handle"
import type { Current } from "@/features/conversation/current"
import type { Part } from "@/features/conversation/details/usePanel"
import { useTakers } from "@/features/conversation/header/useTakers"
import { canUnsubscribe } from "@/features/conversation/messages/leave"
import type { Open } from "@/features/conversation/open"
import { canRetry } from "@/features/conversation/messages/retry"
import { useDraftActions, useRetry } from "@/features/conversation/queries"
import { canSplit, canStartSplit } from "@/features/conversation/split"
import type { Colleagues } from "@/features/conversation/useColleagues"
import type { Find } from "@/features/conversation/useFind"
import type { ThreadData } from "@/features/conversation/useThread"
import type { Message } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import type { PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"
import { useInboxes } from "@/lib/workspace"

type ActionName = keyof typeof SHORTCUTS

function focusedMessage() {
  return document.activeElement?.closest("[data-message-id]")?.getAttribute("data-message-id") ?? undefined
}

export function useActions({
  current: { c, channel, inbox, letters, trashed, editable, actions, changes, ai },
  thread,
  composer,
  find,
  colleagues,
  onOpen,
  onDetails,
  onUnread,
  onQuoted,
  onExpand,
  onEdit,
  onCancelSchedule,
  onTiming,
}: {
  current: Current
  thread: ThreadData
  composer: Composer
  find: Find
  colleagues: Colleagues
  onOpen: (open: Open) => void
  onDetails: (part?: Part) => void
  onUnread: () => void
  onQuoted: () => void
  onExpand: () => void
  onEdit: (m: Message) => void
  onCancelSchedule: (m: Message) => void
  onTiming: (id: string) => void
}): PageAction[][] {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { canManage, membership } = useSession()
  const takers = useTakers(c.inbox_id)
  const drafts = useDraftActions()
  const movable = (useInboxes().data ?? []).some((i) => i.id !== c.inbox_id && i.purpose === c.inbox_purpose)
  const mail = c.inbox_purpose === "mail"
  const { suggestion, planned, emailTo } = thread
  const next = planned[0]
  const unsent = next && !next.scheduled_at ? next : undefined
  const undelivered = thread.shown.findLast((m) => canRetry(m, c))
  const retry = useRetry()
  const lists = mail ? thread.inbound.filter(canUnsubscribe) : []
  const starts = canSplit(c, inbox, membership.member_id) ? thread.shown.filter(canStartSplit) : []
  const closed = c.status === "closed"
  const handling = c.ai?.state === "handling"
  const explained = !!ai.target()
  const mate = colleagues.mate?.name ?? ""

  const entry = (
    id: ActionName,
    label: string,
    run: () => void,
    shown: boolean,
    rest: Partial<PageAction> = {}
  ): PageAction[] => (shown ? [{ id, label, keys: SHORTCUTS[id], run, ...rest }] : [])
  const quiet = { quiet: true }
  const bad = { destructive: true }

  const writing = [
    ...entry(
      "reply",
      t`Reply`,
      () => {
        if (colleagues.mate) colleagues.claim()
        else composer.call((h) => (mail ? h.replyAll(false) : h.focus("message")))
      },
      true,
      quiet
    ),
    ...entry("replyAll", t`Reply all`, () => composer.call((h) => h.replyAll(true)), !!emailTo, quiet),
    ...entry("note", t`Write a note`, () => composer.call((h) => h.focus("note")), true, quiet),
    ...entry("hand", t`Assign`, () => onOpen("assign"), takers.any, quiet),
    ...entry(
      "take",
      handling ? t`Take over` : t`Assign to me`,
      () => void actions.claim(),
      handling || (takers.any && c.assignee_id !== membership.member_id),
      quiet
    ),
    ...entry("leave", t`Leave it to ${mate}`, colleagues.leave, !!colleagues.mate, quiet),
    ...entry("snooze", t`Snooze`, () => onOpen("snooze"), true, quiet),
    ...entry("close", closed ? t`Reopen` : t`Done`, closed ? actions.reopen : actions.close, true, quiet),
    ...entry(
      "backToDo",
      t`Back to To do`,
      () => changes.update({ status: "open" }),
      c.status === "pending" || c.status === "snoozed"
    ),
    ...entry("labels", t`Labels`, () => onOpen("labels"), true),
    ...entry("tags", t`People tags`, () => onOpen("tags"), true),
    ...entry("priority", t`Priority`, () => onOpen("priority"), true),
    ...entry("progress", t`Progress`, () => onOpen("progress"), c.kind === "feedback"),
    ...entry("move", t`Move to inbox`, () => onOpen("move"), movable),
    ...entry("merge", t`Merge into another conversation…`, () => onOpen("merge"), !c.spam),
    ...entry(
      "split",
      t`Split from here…`,
      () => {
        const focused = focusedMessage()
        const m = starts.find((x) => x.id === focused) ?? starts.at(-1)
        if (m) onOpen({ split: m.id })
      },
      starts.length > 0
    ),
    ...entry("forward", t`Forward by e-mail…`, () => onOpen({ forward: focusedMessage() }), true),
    ...entry(
      "unsubscribe",
      t({ message: "Unsubscribe", context: "leave a sender's mailing list" }),
      () => {
        const focused = focusedMessage()
        const m = lists.find((x) => x.id === focused) ?? lists.at(-1)
        if (m) onOpen({ unsubscribe: m.id })
      },
      lists.length > 0
    ),
    ...entry("attach", t`Attach files`, () => composer.call((h) => h.attach()), true, quiet),
    ...entry("emoji", t`Emoji`, () => composer.call((h) => h.emoji()), true, quiet),
    ...entry("insert", t`Canned reply, macro or help article`, () => composer.call((h) => h.insertMenu()), true, quiet),
    ...entry("article", t`Help article`, () => composer.call((h) => h.article()), true, quiet),
    ...entry(
      "design",
      t`Send in an e-mail design`,
      () => composer.call((h) => h.design()),
      channel?.kind === "email",
      quiet
    ),
    ...entry("recipients", t`Recipients`, () => composer.call((h) => h.recipients()), channel?.kind === "email", quiet),
    ...entry("signature", t`Signature`, () => composer.call((h) => h.signature()), !!emailTo, quiet),
    ...entry("sendAs", t`Send from`, () => composer.call((h) => h.sendAs()), !!emailTo, quiet),
    ...entry(
      "discardSuggestion",
      t`Discard the suggested reply`,
      () => suggestion && drafts.discard.mutate(suggestion),
      !!suggestion,
      quiet
    ),
    ...entry("draftWithAi", t`Draft with AI`, () => composer.call((h) => h.draftWithAi()), ai.offered, quiet),
    ...entry("editDraft", t`Edit the draft`, () => next && onEdit(next), !!next, quiet),
    ...entry("changeTime", t`Change the time`, () => next && onTiming(next.id), !!next?.scheduled_at, quiet),
    ...entry("cancelSchedule", t`Cancel schedule`, () => next && onCancelSchedule(next), !!next?.scheduled_at, quiet),
    ...entry(
      "sendAgain",
      t`Send again`,
      () => {
        const onError = (e: unknown) => toast(errorText(e))
        if (unsent) drafts.send.mutate(unsent, { onError })
        else if (undelivered && !retry.isPending) retry.mutate(undelivered, { onError })
      },
      !!(unsent ?? undelivered),
      quiet
    ),
  ]
  const feedback = c.kind === "feedback"
  const linking = [
    ...entry("idea", t`Link to an idea`, () => onOpen("idea"), feedback),
    ...entry("createIssue", t`Create issue`, () => onOpen("createIssue"), feedback),
    ...entry("linkIssue", t`Link issue`, () => onOpen("linkIssue"), feedback),
    ...entry("incident", t`Link to an incident`, () => onOpen("incident"), !mail),
    ...entry("discussion", t`Turn into a discussion`, () => onOpen("discussion"), !mail),
  ]
  const reading = [
    ...entry("contact", t`Details`, () => onDetails(), true),
    ...entry("find", t`Search in this conversation`, () => (find.open ? find.close() : find.start()), true),
    ...entry("transcript", t`E-mail transcript…`, () => onOpen("transcript"), editable),
    ...entry("print", t`Print…`, () => onOpen("print"), true),
    ...entry("unread", t`Mark as unread`, onUnread, !trashed),
    ...entry("pin", changes.pinned ? t`Unpin` : t`Pin to the top`, changes.pin, !trashed),
    ...entry(
      "follow",
      changes.following
        ? t({ message: "Following", context: "a conversation" })
        : t({ message: "Follow", context: "a conversation" }),
      changes.follow,
      !trashed,
      { checked: changes.following }
    ),
    ...entry("star", changes.starred ? t`Remove the star` : t`Star`, changes.star, !trashed),
    ...entry("expand", t`Open or fold all messages`, onExpand, letters, quiet),
    ...entry("quoted", t`Show or hide quoted text`, onQuoted, letters, quiet),
    ...entry(
      "whyAnswer",
      t`Why this answer`,
      () => {
        const m = ai.target(focusedMessage())
        if (m) ai.toggleWhy(m.id)
      },
      explained,
      quiet
    ),
    ...entry(
      "wrongAnswer",
      t`Wrong answer`,
      () => {
        const m = ai.target(focusedMessage())
        const run = m && ai.runOf(m)
        if (run) ai.toggleWrong(run)
      },
      explained,
      quiet
    ),
    ...entry(
      "saveQuestion",
      t`Save question`,
      () => ai.setSaving(ai.savable(focusedMessage()) ?? null),
      !!ai.savable(),
      quiet
    ),
    ...entry("history", t`Other conversations`, () => onDetails("earlier"), true, quiet),
    ...entry("fields", t`Fields`, () => onDetails("fields"), editable, quiet),
    ...entry("sla", t`SLA targets`, () => onDetails("sla"), !!c.sla, quiet),
  ]
  const removing = [
    ...entry("spam", c.spam ? t`Not spam` : t`Mark as spam`, () => changes.update({ spam: !c.spam }), editable),
    ...entry("trash", t`Move to the Trash`, changes.trash, editable && canManage, bad),
    ...entry("restore", t`Restore`, changes.restore, trashed && canManage),
  ]
  return [editable ? writing : [], reading, editable ? linking : [], removing]
}
