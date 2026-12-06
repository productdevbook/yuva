import { Trans, useLingui } from "@lingui/react/macro"
import { BotIcon, MegaphoneIcon, PinIcon, StarIcon } from "lucide-react"
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ErrorLine, SlaBadge, useContactName, useSlaNow } from "@/components/common"
import { autoOpen } from "@/components/common/autoOpen"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SearchError, isSearchError } from "@/components/common/SearchError"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { usePreviewText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { useDraftText } from "@/features/conversation/drafts"
import { TrashLine } from "@/features/conversation/Trash"
import { CategoryPill } from "@/features/feedback/FeedbackList"
import type { InboxAddress } from "@/features/inbox/address"
import { InboxRow } from "@/components/common/InboxRow"
import type { Pick } from "@/hooks/use-row-pick"
import { useListCursor } from "@/features/inbox/listCursor"
import { useConversations } from "@/features/inbox/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { ConversationListItem, ConversationSla } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useTyping } from "@/lib/typing"
import { useChannelMap } from "@/lib/workspace"

const InboxBulk = lazy(() => import("@/features/inbox/bulk").then((m) => ({ default: m.InboxBulk })))
const TrashStrip = lazy(() => import("@/features/conversation/TrashBulk").then((m) => ({ default: m.TrashStrip })))

export type ListProps = {
  address: InboxAddress
  split: boolean
  onRows: (ids: string[]) => void
  onSelecting: (selecting: boolean) => void
}

function SlaMark({ sla }: { sla: ConversationSla }) {
  const { state } = useSlaNow(sla)
  return state === "due_soon" || state === "breached" ? <SlaBadge sla={sla} className="max-w-32" /> : null
}

function Snippet({ c, current }: { c: ConversationListItem; current: boolean }) {
  const { t } = useLingui()
  const previewText = usePreviewText()
  const draft = useDraftText(c.id)
  const typing = useTyping(c.id).some((a) => a.type === "contact")
  const m = c.last_message
  if (typing)
    return (
      <span className="text-brand" data-testid="row-typing">
        <Trans>typing…</Trans>
      </span>
    )
  if (draft && !current)
    return (
      <span data-testid="row-draft">
        <span className="font-medium text-brand">
          <Trans>Draft:</Trans>
        </span>{" "}
        {draft}
      </span>
    )
  if (!m) return <>{c.subject.trim() ? "" : t`No messages yet`}</>
  return (
    <>
      {m.author_type === "bot" && (
        <BotIcon className="me-1 inline size-3.5 align-text-bottom" aria-label={t`Bot`} data-testid="row-bot" />
      )}
      {previewText(m)}
    </>
  )
}

function ConversationRow({
  c,
  current,
  cursor,
  pick,
  to,
}: {
  c: ConversationListItem
  current: boolean
  cursor: boolean
  pick: Pick
  to: string
}) {
  const { t } = useLingui()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const contactName = useContactName()
  const feedback = c.kind === "feedback"
  return (
    <InboxRow
      id={c.id}
      inboxId={c.inbox_id}
      sender={contactName(c, channel, c.contact.name, c.contact.email)}
      subject={feedback ? undefined : c.subject.trim()}
      snippet={c.trashed_at ? <TrashLine c={c} /> : <Snippet c={c} current={current} />}
      at={c.last_activity_at}
      unread={c.unread}
      marks={
        <>
          {c.pinned_at && (
            <PinIcon className="size-3 shrink-0 rotate-45 text-faint" aria-label={t`Pinned`} data-testid="row-pinned" />
          )}
          {c.starred && (
            <StarIcon
              className="size-3 shrink-0 fill-current text-faint"
              aria-label={t`Starred`}
              data-testid="row-star"
            />
          )}
          {c.broadcast_id && (
            <MegaphoneIcon
              className="size-3 shrink-0 text-faint"
              aria-label={t`Reply to a broadcast`}
              data-testid="row-broadcast"
            />
          )}
        </>
      }
      trail={
        <>
          {feedback && c.feedback && <CategoryPill category={c.feedback.category} inboxId={c.inbox_id} />}
          {c.sla && <SlaMark sla={c.sla} />}
        </>
      }
      pick={pick}
      current={current}
      cursor={cursor}
      to={to}
    />
  )
}

function EmptyList({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { view, q, narrowed, product } = address
  const texts: Partial<Record<typeof view, string>> = {
    todo: t`Nobody is waiting for a reply.`,
    snoozed: t`Nothing is snoozed.`,
    done: t`Nothing is closed yet.`,
    spam: t`No spam here.`,
    trash: t`The Trash is empty.`,
  }
  return (
    <EmptyView
      testId="list-empty"
      className="flex-1"
      title={
        q ? (
          <Trans>Nothing matches your search here.</Trans>
        ) : narrowed ? (
          <Trans>Nothing matches these filters.</Trans>
        ) : (
          (texts[view] ?? t`No conversations yet.`)
        )
      }
      action={
        (q || narrowed) && (
          <Button
            variant="line"
            size="bar-tall"
            onClick={() => navigate(address.href({ ...address.cleared, product }))}
            data-testid="clear-filters"
          >
            <Trans>Clear search and filters</Trans>
          </Button>
        )
      }
    />
  )
}

export function ConversationList({ address, split, onRows, onSelecting }: ListProps) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const { id, view, filters, href, order, unread, ready } = address
  const scroller = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const list = useConversations(filters, ready)
  const pinnedList = useConversations({ ...filters, pinned: true }, ready)
  const rows = useMemo(() => {
    const loaded = list.data?.pages.flatMap((p) => p.items) ?? []
    const pinned = pinnedList.data?.pages.flatMap((p) => p.items) ?? []
    const top = [...pinned, ...loaded.filter((c) => c.pinned_at && !pinned.some((x) => x.id === c.id))]
    const rest = loaded.filter((c) => !c.pinned_at)
    if (order === "oldest") rest.sort((a, b) => (a.last_activity_at < b.last_activity_at ? -1 : 1))
    return [...top.filter((c) => c.pinned_at), ...rest].filter((c) => !unread || c.unread || c.id === id)
  }, [list.data, pinnedList.data, order, unread, id])
  const ids = useMemo(() => rows.map((c) => c.id), [rows])
  const scope = JSON.stringify([filters, unread, order])
  const sel = useSelection(ids, scope)
  const selecting = sel.count > 0
  const place = filters.trashed ? "trash" : filters.spam ? "spam" : view === "done" ? "done" : "list"
  const [picked, setPicked] = useState(false)
  if (selecting && !picked) setPicked(true)
  const { cursorId } = useListCursor(rows, id, (to) => navigate(href({}, to)), true, scroller, !id, !id)

  useEffect(() => onRows(ids), [onRows, ids])
  useEffect(() => onSelecting(selecting), [onSelecting, selecting])
  useEffect(() => () => onSelecting(false), [onSelecting])
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [scope])

  const first = rows[0]?.id
  useEffect(() => {
    if (split && !id && !list.isPending && first) navigate(href({}, first), autoOpen)
  }, [split, id, list.isPending, first, href, navigate])

  const [nearEnd, setNearEnd] = useState(false)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((entries) => setNearEnd(entries.some((e) => e.isIntersecting)), {
      root: scroller.current,
      rootMargin: "400px",
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  useEffect(() => {
    if (nearEnd && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [nearEnd, hasNextPage, isFetchingNextPage, fetchNextPage, rows.length])

  useHotkeys({
    [SHORTCUTS.select]: () => {
      const at = cursorId ?? id
      if (at) sel.toggle(at)
    },
  })

  const empty = !list.isPending && rows.length === 0 && !hasNextPage
  return (
    <>
      <SearchError error={list.error} className="mx-4 mt-2" />
      {place === "trash" && canManage && (
        <div className="px-4 pt-2">
          <Suspense fallback={null}>
            <TrashStrip />
          </Suspense>
        </div>
      )}
      <div
        ref={scroller}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
        data-testid="list"
      >
        <ul
          className="m-0 flex list-none flex-col gap-px px-0 py-1"
          aria-label={t`Conversations`}
          aria-busy={list.isPending}
          data-testid="list-box"
        >
          {list.isPending && ready && !list.error ? (
            <ListSkeleton />
          ) : (
            rows.map((c) => (
              <ConversationRow
                key={c.id}
                c={c}
                current={c.id === id}
                cursor={c.id === cursorId}
                pick={{ checked: sel.has(c.id), selecting, onToggle: (range) => sel.toggle(c.id, range) }}
                to={href({}, c.id)}
              />
            ))
          )}
        </ul>
        {empty && <EmptyList address={address} />}
        <div ref={sentinel} className="h-px shrink-0" />
        <ErrorLine error={isSearchError(list.error) ? null : list.error} className="px-4 py-2" />
      </div>
      {picked && (
        <Suspense fallback={null}>
          <InboxBulk rows={rows} sel={sel} place={place} active={selecting} />
        </Suspense>
      )}
    </>
  )
}
