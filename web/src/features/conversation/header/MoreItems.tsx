import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Dot } from "@/components/common/Dot"
import { MenuPopup } from "@/components/common/MenuPopup"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { PRIORITIES, useEnumText } from "@/components/common/text"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { Commands } from "@/features/conversation/commands"
import { useCurrent } from "@/features/conversation/current"
import type { MoreView } from "@/features/conversation/header/menus"
import type { FeedbackProgress } from "@/lib/api"
import { useInboxes, useLabels } from "@/lib/workspace"

const PROGRESS: FeedbackProgress[] = ["planned", "in_progress", "done", "wont_do"]

function Item({
  onClick,
  shortcut,
  bad,
  testId,
  children,
}: {
  onClick?: () => void
  shortcut?: string
  bad?: boolean
  testId: string
  children: React.ReactNode
}) {
  if (!onClick) return null
  return (
    <DropdownMenuItem variant={bad ? "destructive" : "default"} onClick={onClick} data-testid={testId}>
      <span className="flex-1">{children}</span>
      {shortcut && <DropdownMenuShortcut>{keyLabel(shortcut).join("")}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  )
}

function Choice({
  on,
  onClick,
  testId,
  children,
}: {
  on?: boolean
  onClick: () => void
  testId?: string
  children: React.ReactNode
}) {
  return (
    <DropdownMenuItem onClick={onClick} data-testid={testId}>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {on && <CheckIcon />}
    </DropdownMenuItem>
  )
}

function Labels() {
  const { c, changes } = useCurrent()
  const labels = useLabels().data ?? []
  const current = new Set(c.labels)
  if (labels.length === 0)
    return (
      <p className="m-0 px-2.5 py-1.5 text-body text-muted-foreground">
        <Trans>No labels yet. Add them in settings.</Trans>
      </p>
    )
  return labels.map((l) => (
    <DropdownMenuCheckboxItem
      key={l.id}
      checked={current.has(l.id)}
      closeOnClick={false}
      onCheckedChange={(on) =>
        changes.update({ labels: on ? [...c.labels, l.id] : c.labels.filter((id) => id !== l.id) })
      }
    >
      <Dot color={l.color} />
      {l.name}
    </DropdownMenuCheckboxItem>
  ))
}

function SubView({ view, run }: { view: Exclude<MoreView, "more">; run: Commands }) {
  const text = useEnumText()
  const { c, changes } = useCurrent()
  const inboxes = useInboxes().data ?? []
  const progress = c.feedback?.progress
  switch (view) {
    case "priority":
      return PRIORITIES.map((p) => (
        <Choice key={p} on={c.priority === p} onClick={() => changes.update({ priority: p })} testId={`priority-${p}`}>
          {text.priority[p]}
        </Choice>
      ))
    case "labels":
      return <Labels />
    case "move":
      return inboxes
        .filter((i) => i.id !== c.inbox_id && i.purpose === c.inbox_purpose)
        .map((i) => (
          <Choice key={i.id} onClick={() => changes.move(i.id)}>
            {i.name}
          </Choice>
        ))
    case "progress":
      return (
        <>
          {PROGRESS.map((p) => (
            <Choice
              key={p}
              on={progress === p}
              onClick={() => changes.update({ feedback_progress: p })}
              testId={`progress-${p}`}
            >
              {text.progress[p]}
            </Choice>
          ))}
          {progress && (
            <Choice onClick={() => changes.update({ feedback_progress: null })} testId="progress-clear">
              <Trans>Clear</Trans>
            </Choice>
          )}
        </>
      )
    case "link":
      return (
        <>
          <Item onClick={run.idea} shortcut={SHORTCUTS.idea} testId="header-idea">
            <Trans>Link to an idea</Trans>
          </Item>
          <Item onClick={run.createIssue} shortcut={SHORTCUTS.createIssue} testId="issue-create">
            <Trans>Create issue</Trans>
          </Item>
          <Item onClick={run.linkIssue} shortcut={SHORTCUTS.linkIssue} testId="issue-link">
            <Trans>Link issue</Trans>
          </Item>
          <Item onClick={run.incident} shortcut={SHORTCUTS.incident} testId="header-incident">
            <Trans>Link to an incident</Trans>
          </Item>
          <Item onClick={run.discussion} shortcut={SHORTCUTS.discussion} testId="header-discussion">
            <Trans>Turn into a discussion</Trans>
          </Item>
        </>
      )
  }
}

export function MoreItems({
  view,
  onView,
  run,
}: {
  view: MoreView
  onView: (v: MoreView | null) => void
  run: Commands
}) {
  const { t } = useLingui()
  const text = useEnumText()
  const { c, changes, editable } = useCurrent()
  const mail = c.inbox_purpose === "mail"
  const movable = (useInboxes().data ?? []).some((i) => i.id !== c.inbox_id && i.purpose === c.inbox_purpose)
  const progress = c.feedback?.progress
  const names: Record<Exclude<MoreView, "more">, string> = {
    priority: t`Priority`,
    labels: t`Labels`,
    move: t`Move to inbox`,
    progress: t`Progress`,
    link: t`Links`,
  }
  const enter = (v: Exclude<MoreView, "more">, hint?: React.ReactNode) => (
    <DropdownMenuItem closeOnClick={false} onClick={() => onView(v)} data-testid={`menu-open-${v}`}>
      <span className="flex-1">{names[v]}</span>
      {hint && <span className="text-caption text-muted-foreground">{hint}</span>}
      <ChevronRightIcon className="rtl:rotate-180" />
    </DropdownMenuItem>
  )
  return (
    <MenuPopup align="end" className="max-h-vh-70 w-70 max-w-viewport overflow-y-auto">
      {view !== "more" ? (
        <>
          <DropdownMenuItem closeOnClick={false} onClick={() => onView("more")} data-testid={`menu-${view}`}>
            <ChevronLeftIcon className="rtl:rotate-180" />
            {names[view]}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <SubView view={view} run={run} />
        </>
      ) : (
        <>
          <Item onClick={run.contact} shortcut={SHORTCUTS.contact} testId="toggle-details">
            <Trans>Details</Trans>
          </Item>
          <Item onClick={run.find} shortcut={SHORTCUTS.find} testId="find-toggle">
            <Trans>Search in this conversation</Trans>
          </Item>
          <Item onClick={run.history} shortcut={SHORTCUTS.history} testId="history-toggle">
            <Trans>Other conversations</Trans>
          </Item>
          <Item onClick={run.unread} shortcut={SHORTCUTS.unread} testId="header-unread">
            <Trans>Mark as unread</Trans>
          </Item>
          <Item onClick={run.pin} shortcut={SHORTCUTS.pin} testId="header-pin">
            {changes.pinned ? <Trans>Unpin</Trans> : <Trans>Pin to the top</Trans>}
          </Item>
          <Item onClick={run.star} shortcut={SHORTCUTS.star} testId="header-star">
            {changes.starred ? <Trans>Remove the star</Trans> : <Trans>Star</Trans>}
          </Item>
          {editable && (
            <>
              <DropdownMenuSeparator />
              <Item onClick={run.take} shortcut={SHORTCUTS.take} testId="header-take">
                <Trans>Assign to me</Trans>
              </Item>
              <Item
                onClick={c.status === "open" ? undefined : () => changes.update({ status: "open" })}
                testId="back-to-waiting"
              >
                <Trans>Back to waiting</Trans>
              </Item>
              {enter("labels", c.labels.length || undefined)}
              {enter("priority", text.priority[c.priority])}
              {c.kind === "feedback" && enter("progress", progress && text.progress[progress])}
              {!mail && enter("link")}
              {movable && enter("move")}
              <DropdownMenuSeparator />
              <Item onClick={run.forward} shortcut={SHORTCUTS.forward} testId="header-forward">
                <Trans>Forward by e-mail…</Trans>
              </Item>
              <Item onClick={run.filterLike} shortcut={SHORTCUTS.filterLike} testId="mail-filter">
                <Trans>Filter messages like this</Trans>
              </Item>
              <Item onClick={run.spam} shortcut={SHORTCUTS.spam} bad={!c.spam} testId="spam-toggle">
                {c.spam ? <Trans>Not spam</Trans> : <Trans>Mark as spam</Trans>}
              </Item>
              <Item onClick={run.trash} shortcut={SHORTCUTS.trash} bad testId="trash-conversation">
                <Trans>Move to the Trash</Trans>
              </Item>
            </>
          )}
        </>
      )}
    </MenuPopup>
  )
}
