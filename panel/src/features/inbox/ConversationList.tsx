import { useLingui } from "@lingui/react/macro"
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ItemGroup } from "@/components/ui/item"
import type { InboxAddress } from "@/features/inbox/address"
import { ConversationRow } from "@/features/inbox/ConversationRow"
import { EmptyList } from "@/features/inbox/EmptyList"
import { ListHead } from "@/features/inbox/ListHead"
import { useListCursor } from "@/features/inbox/listCursor"
import { useConversations } from "@/features/inbox/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import { autoOpen } from "@/lib/autoOpen"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const BulkBar = lazy(() => import("@/features/inbox/bulk/BulkBar").then((m) => ({ default: m.BulkBar })))
const EmptyTrash = lazy(() => import("@/features/inbox/bulk/EmptyTrash").then((m) => ({ default: m.EmptyTrash })))

export type ListProps = {
  address: InboxAddress
  split: boolean
  onRows: (ids: string[]) => void
  onSelecting: (selecting: boolean) => void
}

function useNearEnd(scroller: React.RefObject<HTMLElement | null>, sentinel: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!sentinel.current) return
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      root: scroller.current,
      rootMargin: "400px",
    })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [scroller, sentinel])
  return near
}

export function ConversationList({ address, split, onRows, onSelecting }: ListProps) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const { id, view, filters, href, unread, ready } = address
  const scroller = useRef<HTMLDivElement>(null)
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
    scroller.current?.scrollTo({ top: 0 })
  }, [scope])

  const first = rows[0]?.id
  useEffect(() => {
    if (split && !id && !list.isPending && first) void navigate(href({}, first), autoOpen)
  }, [split, id, list.isPending, first, href, navigate])

  const nearEnd = useNearEnd(scroller, sentinel)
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

  return (
    <>
      <ListHead
        address={address}
        onSelect={rows.length > 0 ? sel.start : undefined}
        bulk={
          selecting && (
            <Suspense fallback={null}>
              <BulkBar rows={rows} sel={sel} place={filters.trashed ? "trash" : filters.spam ? "spam" : "list"} />
            </Suspense>
          )
        }
      />
      {view === "trash" && canManage && (
        <Suspense fallback={null}>
          <EmptyTrash />
        </Suspense>
      )}
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2 pb-4">
        <ListError error={list.error} onRetry={() => void (list.data ? fetchNextPage() : list.refetch())} />
        <ItemGroup className="gap-0!" aria-label={t`Conversations`} aria-busy={list.isPending}>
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
        </ItemGroup>
        {list.data && rows.length === 0 && !hasNextPage && <EmptyList address={address} />}
        {isFetchingNextPage && <RowSkeletons count={2} />}
        <div ref={sentinel} className="h-px shrink-0" />
      </div>
    </>
  )
}
