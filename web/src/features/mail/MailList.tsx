import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon, MailIcon, MailOpenIcon, PaperclipIcon, StarIcon, Trash2Icon } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { ErrorLine, toast } from "@/components/common"
import { BulkBar, type BulkAction } from "@/components/common/BulkBar"
import { EmptyView } from "@/components/common/EmptyView"
import { ListPager } from "@/components/common/ListPager"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ContactAvatar } from "@/components/common/Avatar"
import { SearchError, isSearchError } from "@/components/common/SearchError"
import { MAIL_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatWhen } from "@/components/common/SendLater"
import { formatDateTime, formatShort, useErrorText, usePreviewText } from "@/components/common/text"
import { InlineSearch } from "@/components/shell/InlineSearch"
import { TrashStrip, useTrashTools } from "@/features/conversation/TrashBulk"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useDraftText } from "@/features/conversation/actions"
import { useSnoozeTimes } from "@/features/conversation/HeaderActions"
import { scrollParent } from "@/features/inbox/ChatList"
import { useListActions } from "@/features/inbox/memberState"
import { useListCursor } from "@/features/inbox/listCursor"
import { useBulkUpdateConversations, useConversations } from "@/features/inbox/queries"
import { mailFilters, type Folder } from "@/features/mail/folders"
import { OperatorHelp, OperatorList, useOperatorSuggest } from "@/features/mail/SearchOperators"
import { useStar } from "@/features/mail/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { ConversationListItem, ConversationStatus } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

function sender(c: ConversationListItem) {
  return c.contact.name || c.contact.email || ""
}

function MailRow({
  c,
  folder,
  to,
  current,
  cursor,
  checked,
  selecting,
  showInbox,
  scheduledAt,
  onToggle,
  onStar,
}: {
  c: ConversationListItem
  folder: Folder
  to: string
  current: boolean
  cursor: boolean
  checked: boolean
  selecting: boolean
  showInbox: boolean
  scheduledAt?: string
  onToggle: (range: boolean) => void
  onStar: () => void
}) {
  const { t, i18n } = useLingui()
  const previewText = usePreviewText()
  const draft = useDraftText(c.id)
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)
  const who = sender(c) || t`Unknown sender`
  const subject = c.subject.trim() || t`(no subject)`
  const line = c.last_message ? previewText(c.last_message) : ""
  const starred = !!c.starred
  const name = folder === "sent" || folder === "scheduled" ? t`To: ${who}` : who
  return (
    <ListRow
      variant="queue"
      to={to}
      rowId={c.id}
      current={current}
      cursor={cursor}
      unread={c.unread}
      check={{ checked, selecting, name: who, onToggle }}
      label={inbox ? `${name}, ${subject}, ${inbox.name}` : undefined}
      testId="mail-row"
      icon={<ContactAvatar name={who} mark={inbox?.branding.color ?? ""} className="size-6.5" />}
      sender={
        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-top">
          {c.unread && (
            <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label={t`Unread`} data-testid="row-unread" />
          )}
          <span className="min-w-0 truncate" data-testid="mail-sender">
            {name}
          </span>
        </span>
      }
      title={<span data-testid="mail-subject">{subject}</span>}
      secondary={
        draft && !current ? (
          <>
            <span className="font-medium text-destructive">
              <Trans>Draft:</Trans>
            </span>{" "}
            {draft}
          </>
        ) : (
          <>
            {showInbox && inbox && `${inbox.name} · `}
            <span className={cn(c.last_message?.redacted && "italic")} data-testid="mail-line">
              {line}
            </span>
          </>
        )
      }
      labels={
        ((c.status === "snoozed" && folder !== "snoozed") || c.has_attachments) && (
          <>
            {c.status === "snoozed" && folder !== "snoozed" && (
              <ClockIcon className="size-3.5 shrink-0 text-faint" aria-label={t`Snoozed`} />
            )}
            {c.has_attachments && (
              <PaperclipIcon
                className="size-3.5 shrink-0 text-faint"
                aria-label={t`Has attachments`}
                data-testid="mail-attachment"
              />
            )}
          </>
        )
      }
      date={
        scheduledAt ? (
          <time dateTime={scheduledAt} className="flex items-center gap-1 text-warning" data-testid="mail-scheduled-at">
            <ClockIcon className="size-3" aria-hidden />
            {formatWhen(scheduledAt, i18n.locale)}
          </time>
        ) : (
          <time
            dateTime={c.last_activity_at}
            title={formatDateTime(c.last_activity_at, i18n.locale)}
            className={cn(c.unread && "font-medium text-foreground")}
          >
            {formatShort(c.last_activity_at, i18n.locale)}
          </time>
        )
      }
      action={
        <Button
          variant="ghost"
          size="icon-bar"
          onClick={onStar}
          className={cn(
            starred
              ? "text-warning"
              : "text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 phone:opacity-100"
          )}
          aria-pressed={starred}
          aria-label={starred ? t`Remove the star` : t`Star`}
          title={starred ? t`Remove the star (S)` : t`Star (S)`}
          data-testid="mail-star"
        >
          <StarIcon aria-hidden className={cn(starred && "fill-current")} />
        </Button>
      }
    />
  )
}

function statusGroups(prev: ConversationListItem[]) {
  const groups = new Map<string, { status: ConversationStatus; until?: string; ids: string[] }>()
  for (const c of prev) {
    const until =
      c.status === "snoozed" && c.snooze_until && Date.parse(c.snooze_until) > Date.now() ? c.snooze_until : undefined
    const status: ConversationStatus = c.status === "snoozed" && !until ? "open" : c.status
    const key = `${status}|${until ?? ""}`
    const g = groups.get(key) ?? { status, until, ids: [] }
    g.ids.push(c.id)
    groups.set(key, g)
  }
  return groups.values()
}

export function MailList({
  box,
  folder,
  currentId,
  onOpen,
  linkTo,
  active,
  pagerSlot,
  searchSlot,
  place,
  onSelecting,
  autoOpen = false,
  onRows,
}: {
  box: string
  folder: Folder
  currentId: string | null
  onOpen: (id: string, auto?: boolean) => void
  linkTo: (id: string) => string
  active: boolean
  pagerSlot?: HTMLElement | null
  searchSlot?: HTMLElement | null
  place?: string
  onSelecting?: (count: number) => void
  autoOpen?: boolean
  onRows?: (count: number | null) => void
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { canManage } = useSession()
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 250)
  const scroller = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const [nearEnd, setNearEnd] = useState(false)
  const list = useConversations(mailFilters(box, folder, q))
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data])
  const browsing = !currentId
  const { cursorId, setCursorId, moveCursor, openCursor, step } = useListCursor(
    rows,
    currentId,
    onOpen,
    active,
    scroller,
    browsing,
    browsing
  )
  const sel = useSelection(
    rows.map((c) => c.id),
    `${box}|${folder}|${q}`
  )
  const selecting = sel.selecting || sel.count > 0
  const star = useStar()
  const bulk = useBulkUpdateConversations()
  const memberActions = useListActions()
  const times = useSnoozeTimes()
  const failed = (e: unknown) => toast(errorText(e))

  const [scope, setScope] = useState(`${box}|${folder}`)
  if (scope !== `${box}|${folder}`) {
    setScope(`${box}|${folder}`)
    setCursorId(null)
    setQuery("")
  }
  useEffect(() => {
    scrollParent(scroller.current)?.scrollTo({ top: 0 })
  }, [box, folder])

  const first = rows[0]?.id
  useEffect(() => {
    if (autoOpen && active && !currentId && !list.isPending && first) onOpen(first, true)
  }, [autoOpen, active, currentId, list.isPending, first, onOpen])
  const rowCount = list.isPending ? null : rows.length
  useEffect(() => {
    onRows?.(rowCount)
  }, [rowCount, onRows])

  const count = sel.count
  useEffect(() => {
    onSelecting?.(count)
  }, [count, onSelecting])
  useEffect(() => () => onSelecting?.(0), [onSelecting])

  useEffect(() => {
    const el = sentinel.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => setNearEnd(entries.some((e) => e.isIntersecting)), {
      root: scrollParent(el),
      rootMargin: "400px",
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  useEffect(() => {
    if (nearEnd && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [nearEnd, hasNextPage, isFetchingNextPage, fetchNextPage, rows.length])

  const chosenRows = rows.filter((c) => sel.has(c.id))
  const chosen = chosenRows.map((c) => c.id)
  const none = chosen.length === 0
  const inTrash = folder === "trash"
  const trashTools = useTrashTools()
  const stopSelecting = sel.stop

  const restoreStatus = (prev: ConversationListItem[]) => {
    for (const g of statusGroups(prev))
      bulk.mutate({ conversation_ids: g.ids, status: g.status, snooze_until: g.until }, { onError: failed })
  }
  const setStatus = (status: "open" | "closed", done: (n: number) => string) => {
    const prev = chosenRows.filter((c) => c.status !== status).slice(0, 100)
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), status },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          if (ids.size > 0) toast(done(ids.size), () => restoreStatus(prev.filter((c) => ids.has(c.id))))
          const missed = r.failed.length
          if (missed > 0) toast(t`${missed} could not be changed`)
          stopSelecting()
        },
        onError: failed,
      }
    )
  }
  const archiveChosen = () => setStatus("closed", (n) => t`${n} archived`)
  const inboxChosen = () => setStatus("open", (n) => t`${n} moved to the Inbox`)
  const snoozeChosen = (at: Date, when: string) => {
    const prev = chosenRows.slice(0, 100)
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), status: "snoozed", snooze_until: at.toISOString() },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          const n = ids.size
          if (n > 0) toast(t`${n} snoozed, back ${when}`, () => restoreStatus(prev.filter((c) => ids.has(c.id))))
          stopSelecting()
        },
        onError: failed,
      }
    )
  }
  const anyUnread = chosenRows.some((c) => c.unread)
  const anyRead = chosenRows.some((c) => !c.unread)
  const markChosen = (read: boolean) => {
    const ids = chosenRows.filter((c) => c.unread === read).map((c) => c.id)
    const n = ids.length
    if (n === 0) return
    const apply = (to: boolean) => {
      for (const id of ids) {
        if (to) memberActions.markRead(id)
        else memberActions.markUnread(id)
      }
    }
    apply(read)
    toast(read ? t`${n} marked as read` : t`${n} marked as unread`, () => apply(!read))
    stopSelecting()
  }
  const readChosen = () => markChosen(anyUnread)
  const allStarred = chosenRows.length > 0 && chosenRows.every((c) => c.starred)
  const starChosen = () => {
    const ids = chosenRows.filter((c) => !!c.starred === allStarred).map((c) => c.id)
    star(ids, !allStarred)
    stopSelecting()
  }
  const setTrashed = async (ids: string[], trashed: boolean) => {
    const done: string[] = []
    try {
      for (let at = 0; at < ids.length; at += 100) {
        const r = await bulk.mutateAsync({ conversation_ids: ids.slice(at, at + 100), trashed })
        done.push(...r.updated.map((c) => c.id))
      }
    } catch (e) {
      failed(e)
    }
    return done
  }
  const trashChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    void setTrashed(ids, true).then((done) => {
      if (done.length === 0) return
      toast(t`${done.length} moved to the Trash`, () => void setTrashed(done, false))
      stopSelecting()
    })
  }
  const restoreChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    void setTrashed(ids, false).then((done) => {
      if (done.length === 0) return
      toast(t`${done.length} restored`, () => void setTrashed(done, true))
      stopSelecting()
    })
  }

  const deleteChosen = () =>
    trashTools.deleteForever([...chosen], (id) => chosenRows.find((c) => c.id === id)?.subject || id, stopSelecting)

  const listKeys: Record<string, () => void> = {
    [MAIL_KEYS.select]: () => {
      const id = cursorId ?? currentId
      if (id) sel.toggle(id)
    },
  }
  const selectionKeys: Record<string, () => void> = !none
    ? inTrash
      ? { [MAIL_KEYS.restore]: restoreChosen, [MAIL_KEYS.deleteForever]: deleteChosen }
      : {
          [MAIL_KEYS.archive]: folder === "archive" ? inboxChosen : archiveChosen,
          [MAIL_KEYS.star]: starChosen,
          [MAIL_KEYS.unread]: readChosen,
          ...(canManage ? { [MAIL_KEYS.trash]: trashChosen } : {}),
        }
    : {}
  useHotkeys({ ...listKeys, ...selectionKeys }, active)

  const searchInput = useRef<HTMLInputElement>(null)
  const suggest = useOperatorSuggest(query, setQuery, searchInput)
  const searchBox =
    searchSlot &&
    createPortal(
      <InlineSearch
        value={query}
        onChange={(v, e) => {
          setQuery(v)
          if (e) suggest.typed(e)
          setCursorId(null)
        }}
        inputRef={searchInput}
        inputProps={suggest.inputProps}
        onKeyDown={(e) => {
          if (suggest.onKeyDown(e)) return
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            moveCursor(e.key === "ArrowDown" ? 1 : -1)
          } else if (e.key === "Enter") {
            e.preventDefault()
            openCursor()
          }
        }}
        name="mail-search"
        placeholder={t`Search mail`}
        label={t`Search mail`}
        end={<OperatorHelp />}
        testId="mail-search"
      >
        <div className="absolute end-0 top-full z-30 w-80 max-w-viewport">
          <OperatorList s={suggest} />
        </div>
      </InlineSearch>,
      searchSlot
    )

  const busy = bulk.isPending
  const bulkActions: BulkAction[] = inTrash
    ? [
        {
          key: "restore",
          label: <Trans>Restore</Trans>,
          disabled: none || busy,
          onClick: restoreChosen,
          title: t`Restore (Z)`,
          testId: "restore-selected",
        },
        {
          key: "delete-forever",
          label: <Trans>Delete forever</Trans>,
          bad: true,
          disabled: none || trashTools.pending,
          onClick: deleteChosen,
          title: t`Delete for good (${MAIL_KEYS.deleteForever})`,
          testId: "delete-forever-selected",
        },
      ]
    : [
        folder === "archive"
          ? {
              key: "inbox",
              label: <Trans>Move to the Inbox</Trans>,
              disabled: none || busy,
              onClick: inboxChosen,
              title: t`Move to the Inbox (E)`,
              testId: "inbox-selected",
            }
          : {
              key: "archive",
              label: <Trans>Archive</Trans>,
              disabled: none || busy,
              onClick: archiveChosen,
              title: t`Archive (E)`,
              testId: "archive-selected",
            },
        {
          key: "read",
          label: <Trans>Mark as read</Trans>,
          name: t`Mark as read`,
          icon: <MailOpenIcon aria-hidden />,
          iconOnly: true,
          disabled: !anyUnread,
          onClick: () => markChosen(true),
          title: t`Mark as read (U)`,
          testId: "read-selected",
        },
        {
          key: "unread",
          label: <Trans>Mark as unread</Trans>,
          name: t`Mark as unread`,
          icon: <MailIcon aria-hidden />,
          iconOnly: true,
          disabled: !anyRead,
          onClick: () => markChosen(false),
          title: t`Mark as unread (U)`,
          testId: "unread-selected",
        },
        {
          key: "star",
          label: allStarred ? <Trans>Remove the star</Trans> : <Trans>Star</Trans>,
          icon: <StarIcon aria-hidden className={cn(allStarred && "fill-current text-warning")} />,
          disabled: none,
          onClick: starChosen,
          title: t`Star or unstar (S)`,
          testId: "star-selected",
        },
        {
          key: "snooze",
          label: <Trans>Snooze</Trans>,
          disabled: none || busy,
          heading: <Trans>When should they come back?</Trans>,
          items: times.map((o) => ({
            key: o.label,
            label: o.label,
            detail: o.detail,
            onClick: () => snoozeChosen(o.at, o.when),
          })),
          testId: "snooze-selected",
        },
        ...(canManage
          ? [
              {
                key: "trash",
                label: <Trans>Delete</Trans>,
                icon: <Trash2Icon aria-hidden />,
                bad: true,
                disabled: none || busy,
                onClick: trashChosen,
                title: t`Move to the Trash (#)`,
                testId: "trash-selected",
              },
            ]
          : []),
      ]

  const empty: Record<Folder, React.ReactNode> = {
    inbox: <Trans>Your inbox is empty.</Trans>,
    starred: <Trans>Star a mail to keep it here.</Trans>,
    snoozed: <Trans>Nothing is snoozed.</Trans>,
    sent: <Trans>You have not sent any mail yet.</Trans>,
    drafts: <Trans>You have no drafts. Mail you start writing is kept here.</Trans>,
    scheduled: <Trans>No mail is scheduled. Pick Send later to send mail at a time you choose.</Trans>,
    archive: <Trans>Nothing is archived yet.</Trans>,
    trash: <Trans>The Trash is empty.</Trans>,
  }

  const at = currentId ? rows.findIndex((c) => c.id === currentId) : -1
  const pager =
    pagerSlot &&
    currentId &&
    createPortal(
      <ListPager
        variant="compact"
        at={at}
        total={rows.length}
        more={!!hasNextPage}
        place={place ?? t`Mail`}
        onPrevious={() => step(-1)}
        onNext={() => step(1)}
        previousLabel={t`Newer mail (${SHORTCUTS.previous})`}
        nextLabel={t`Older mail (${SHORTCUTS.next})`}
      />,
      pagerSlot
    )

  return (
    <nav aria-label={t`Mail`} className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="mail-list">
      {pager}
      {searchBox}
      <SearchError error={list.error} className="mx-3 mt-2" />
      {inTrash && (
        <div className="px-3 pt-2 empty:hidden [&>*]:mx-0 [&>*]:mb-0">
          <TrashStrip onEmpty={(n) => trashTools.emptyTrash(n)} busy={trashTools.pending} />
        </div>
      )}
      <SelectAllRow selection={sel} total={rows.length} label={t`Select all`}>
        <Trans>Select all</Trans>
      </SelectAllRow>
      <div className="flex min-h-0 grow flex-col overflow-y-auto">
        <div ref={scroller} className="flex flex-1 flex-col" data-testid="list">
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list-box" aria-busy={list.isPending}>
            {list.isPending ? (
              <ListSkeleton />
            ) : (
              rows.map((c) => (
                <MailRow
                  key={c.id}
                  c={c}
                  folder={folder}
                  to={linkTo(c.id)}
                  current={c.id === currentId}
                  cursor={c.id === cursorId}
                  checked={sel.has(c.id)}
                  selecting={selecting}
                  showInbox={box === "all"}
                  scheduledAt={folder === "scheduled" ? c.scheduled_at : undefined}
                  onToggle={(range) => sel.toggle(c.id, range)}
                  onStar={() => star([c.id], !c.starred)}
                />
              ))
            )}
            {isFetchingNextPage && (
              <li className="flex h-14 items-center px-4">
                <Skeleton className="h-3 w-48" />
              </li>
            )}
          </ul>
          {!list.isPending && rows.length === 0 && !hasNextPage && (
            <EmptyView testId="list-empty" title={q ? <Trans>No mail matches your search.</Trans> : empty[folder]} />
          )}
          <div ref={sentinel} className="h-px" />
          <ErrorLine error={isSearchError(list.error) ? null : list.error} className="px-4 py-2" />
        </div>
      </div>
      <BulkBar selection={sel} busy={busy} placement="dock" actions={bulkActions} />
      {trashTools.dialogs}
    </nav>
  )
}
