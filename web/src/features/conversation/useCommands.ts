import { useNavigate } from "react-router"

import { SHORTCUTS } from "@/components/common/shortcuts"
import { toast } from "@/components/common/Toast"
import { useErrorText } from "@/components/common/text"
import { useCommandHandlers, useInsertHandler, type CommandName, type Commands } from "@/features/conversation/commands"
import type { Composer } from "@/features/conversation/composer/handle"
import type { Current } from "@/features/conversation/current"
import type { Dialog, OpenMenu } from "@/features/conversation/header/menus"
import { useTakers } from "@/features/conversation/header/useTakers"
import { useDraftActions } from "@/features/conversation/queries"
import type { Colleagues } from "@/features/conversation/useColleagues"
import type { Find } from "@/features/conversation/useFind"
import type { ThreadData } from "@/features/conversation/useThread"
import { useFilterAccess } from "@/features/mail/folders"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"

export function useFilterLike(inboxId: string) {
  const navigate = useNavigate()
  const allowed = useFilterAccess(inboxId)
  return allowed ? (m: Message) => navigate(`/mail/${inboxId}/filters?message=${encodeURIComponent(m.id)}`) : undefined
}

export function useCommands({
  current: { c, channel, letters, trashed, editable, actions, changes },
  thread,
  composer,
  find,
  colleagues,
  enabled,
  onMenu,
  onDialog,
  onDetails,
  onReveal,
  onUnread,
  onQuoted,
  onExpand,
  onEdit,
  onCancelSchedule,
  onTiming,
  onFilter,
}: {
  current: Current
  thread: ThreadData
  composer: Composer
  find: Find
  colleagues: Colleagues
  enabled: boolean
  onMenu: (menu: OpenMenu) => void
  onDialog: (dialog: Dialog) => void
  onDetails: () => void
  onReveal: (part: "fields" | "earlier") => void
  onUnread: () => void
  onQuoted: () => void
  onExpand: () => void
  onEdit: (m: Message) => void
  onCancelSchedule: (m: Message) => void
  onTiming: (id: string) => void
  onFilter?: (m: Message) => void
}): Commands {
  const errorText = useErrorText()
  const { canManage, membership } = useSession()
  const takers = useTakers(c.inbox_id)
  const drafts = useDraftActions()
  const mail = c.inbox_purpose === "mail"
  const { suggestion, planned } = thread
  const next = planned[0]
  const likeable = thread.inbound.findLast((m) => !!m.email)
  const when = <T>(test: unknown, run: T) => (test ? run : undefined)

  const reading: Commands = {
    contact: onDetails,
    history: () => onReveal("earlier"),
    find: () => (find.open ? find.close() : find.start()),
    quoted: onQuoted,
    expand: when(letters, onExpand),
    unread: when(!trashed, onUnread),
    pin: when(!trashed, changes.pin),
    star: when(!trashed, changes.star),
    more: () => onMenu("more"),
  }
  const focused = () =>
    document.activeElement?.closest("[data-message-id]")?.getAttribute("data-message-id") ?? undefined
  const writing: Commands = {
    reply: () => {
      if (colleagues.mate) colleagues.claim()
      else composer.call((h) => (mail ? h.replyAll(false) : h.focus("message")))
    },
    replyAll: when(thread.emailTo, () => composer.call((h) => h.replyAll(true))),
    note: () => composer.call((h) => h.focus("note")),
    attach: () => composer.call((h) => h.attach()),
    article: () => composer.call((h) => h.article()),
    design: when(channel?.kind === "email", () => composer.call((h) => h.design())),
    recipients: when(thread.emailTo, () => composer.call((h) => h.recipients())),
    signature: when(thread.emailTo, () => composer.call((h) => h.signature())),
    sendAs: when(thread.emailTo, () => composer.call((h) => h.sendAs())),
    emoji: () => composer.call((h) => h.emoji()),
    insert: () => composer.call((h) => h.insertMenu()),
    discardSuggestion: when(suggestion, () => suggestion && drafts.discard.mutate(suggestion)),
    take: when(c.assignee_id !== membership.member_id, actions.claim),
    hand: when(takers.any, () => onMenu("hand")),
    assignTeam: when(takers.teams.length > 0, () => onMenu("hand")),
    leave: when(colleagues.mate, colleagues.leave),
    snooze: () => onMenu("snooze"),
    close: c.status === "closed" ? actions.reopen : actions.close,
    labels: () => onMenu("labels"),
    fields: () => onReveal("fields"),
    progress: when(c.kind === "feedback", () => onMenu("progress")),
    sla: when(c.sla, () => onMenu("sla")),
    spam: () => changes.update({ spam: !c.spam }),
    trash: when(canManage, changes.trash),
    forward: () => onDialog({ kind: "forward", messageId: focused() }),
    filterLike: when(onFilter && likeable, () => likeable && onFilter?.(likeable)),
    discussion: when(!mail, () => onDialog({ kind: "discussion" })),
    incident: when(!mail, () => onDialog({ kind: "incident" })),
    idea: when(c.kind === "feedback", () => onDialog({ kind: "idea" })),
    createIssue: when(c.kind === "feedback", () => onDialog({ kind: "issue", mode: "create" })),
    linkIssue: when(c.kind === "feedback", () => onDialog({ kind: "issue", mode: "link" })),
    editDraft: when(next, () => onEdit(next)),
    changeTime: when(next?.scheduled_at, () => onTiming(next.id)),
    cancelSchedule: when(next?.scheduled_at, () => onCancelSchedule(next)),
    sendAgain: when(next && !next.scheduled_at, () =>
      drafts.send.mutate(next, { onError: (e) => toast(errorText(e)) })
    ),
  }
  const commands: Commands = {
    ...reading,
    ...(editable ? writing : {}),
    ...(trashed && canManage ? { restore: changes.restore } : {}),
  }
  useCommandHandlers(commands)
  useInsertHandler((choice) => {
    if (editable) composer.call((h) => h.insert(choice))
  })
  useHotkeys(
    Object.fromEntries(
      Object.entries(commands).flatMap(([name, run]) => (run ? [[SHORTCUTS[name as CommandName], () => run()]] : []))
    ),
    enabled
  )
  return commands
}
