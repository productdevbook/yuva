import { useLingui } from "@lingui/react/macro"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import type { InboxAddress } from "@/features/inbox/address"
import { ConversationRow } from "@/features/inbox/ConversationRow"
import { EmptyList } from "@/features/inbox/EmptyList"
import { ListBand } from "@/features/inbox/ListBand"
import { ListHead } from "@/features/inbox/ListHead"
import { ListHint } from "@/features/inbox/ListHint"
import { useListCursor } from "@/features/inbox/listCursor"
import { useConversations } from "@/features/inbox/queries"
import { QueueStats } from "@/features/inbox/QueueStats"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useReplace } from "@/hooks/use-replace"
import { useSelection } from "@/hooks/use-selection"
import { autoOpen } from "@/lib/autoOpen"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const BulkBar = lazy(() => import("@/features/inbox/bulk/BulkBar").then((m) => ({ default: m.BulkBar })))
const EmptyTrash = lazy(() => import("@/features/inbox/bulk/EmptyTrash").then((m) => ({ default: m.EmptyTrash })))

export type ListProps = {
  address: InboxAddress
  views: ViewActions
  split: boolean
  onRows: (ids: string[]) => void
  onSelecting: (selecting: boolean) => void
  start?: React.ReactNode
}

function useNearEnd(sentinel: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!sentinel.current) return
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      rootMargin: "400px",
    })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [sentinel])
  return near
}

export function ConversationList({ address, views, split, onRows, onSelecting, start }: ListProps) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const replace = useReplace()
  const { canManage } = useSession()
  const { id, view, filters, href, unread, ready } = address
  const scroller = useRef<HTMLElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const list = useConversations(filters, ready)
  const pinnedList = useConversations({ ...filters, pinned: true }, ready)
  const rows = useMemo(() => {
    const loaded = list.data?.pages.flatMap((p) => p.items) ?? []
    const pinned = pinnedList.data?.pages.flatMap((p) => p.items) ?? []
    const top = [...pinned, ...loaded.filter((c) => c.pinned_at && !pinned.some((x) => x.id === c.id))]
    const rest = loaded.filter((c) => !c.pinned_at)
    return [...top.filter((c) => c.pinned_at), ...rest].filter((c) => !unread || c.unread || c.id === id)
  }, [list.data, pinnedList.data, unread, id])
  const ids = useMemo(() => rows.map((c) => c.id), [rows])
  const scope = JSON.stringify([filters, unread])
  const sel = useSelection(ids, scope)
  const { selecting } = sel
  const { cursorId } = useListCursor(rows, id, (to) => void navigate(href({}, to)), true, scroller, !id, !id)

  useEffect(() => onRows(ids), [onRows, ids])
  useEffect(() => onSelecting(selecting), [onSelecting, selecting])
  useEffect(() => () => onSelecting(false), [onSelecting])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [scope])

  const first = rows[0]?.id
  useEffect(() => {
    if (split && !id && !list.isPending && first) void replace(href({}, first), autoOpen)
  }, [split, id, list.isPending, first, href, replace])

  const nearEnd = useNearEnd(sentinel)
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list
  useEffect(() => {
    if (nearEnd && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [nearEnd, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, rows.length])

  useHotkeys({
    [SHORTCUTS.select]: () => {
      const at = cursorId ?? id
      if (at) sel.toggle(at)
    },
  })
  useHotkeys({ Escape: sel.stop }, selecting)

  const todo = view === "todo" && !address.saved && !address.q && !address.narrowed
  return (
    <>
      <ListHead
        address={address}
        views={views}
        start={start}
        onSelect={rows.length > 0 ? sel.start : undefined}
        stats={todo && list.data && !hasNextPage && <QueueStats address={address} rows={rows} />}
      />
      {view === "trash" && canManage && (
        <Suspense fallback={null}>
          <EmptyTrash />
        </Suspense>
      )}
      <ListError error={list.error} onRetry={() => void (list.data ? fetchNextPage() : list.refetch())} />
      <section
        ref={scroller}
        className="overflow-hidden rounded-lg border bg-background max-md:-mx-4 max-md:rounded-none max-md:border-x-0"
      >
        {selecting ? (
          <Suspense fallback={null}>
            <BulkBar rows={rows} sel={sel} place={filters.trashed ? "trash" : filters.spam ? "spam" : "list"} />
          </Suspense>
        ) : (
          <ListBand address={address} sel={sel} count={rows.length} />
        )}
        <div role="list" aria-label={t`Conversations`} aria-busy={list.isPending}>
          {list.isPending ? (
            <RowSkeletons />
          ) : (
            rows.map((c) => (
              <ConversationRow
                key={c.id}
                c={c}
                to={href({}, c.id)}
                waiting={filters.sort === "waiting"}
                current={c.id === id}
                cursor={c.id === cursorId}
                pick={{ checked: sel.has(c.id), selecting, onToggle: (range) => sel.toggle(c.id, range) }}
              />
            ))
          )}
        </div>
        {list.data && rows.length === 0 && !hasNextPage && <EmptyList address={address} />}
        {isFetchingNextPage && <RowSkeletons count={2} />}
      </section>
      {rows.length > 0 && <ListHint selecting={selecting} waiting={filters.sort === "waiting"} />}
      <div ref={sentinel} className="h-px shrink-0" />
    </>
  )
}
