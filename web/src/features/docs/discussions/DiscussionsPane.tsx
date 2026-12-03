import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"
import { useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { DISCUSSION_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { DiscussionBulkBar } from "@/features/docs/discussions/Bulk"
import { LoadMore, ThreadRow } from "@/features/docs/discussions/parts"
import { threadLink, useDiscussions, type ThreadView } from "@/features/docs/discussions/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useResetState } from "@/hooks/use-reset-state"
import { useSelection } from "@/hooks/use-selection"
import type { Discussion } from "@/lib/api"
import type { DiscussionFilters } from "@/lib/keys"

export function ThreadList({
  filters,
  showPage,
  from,
  keyboard,
  empty,
  link,
  currentId,
  selectable,
}: {
  filters: DiscussionFilters
  showPage: boolean
  from?: string
  keyboard?: boolean
  empty: React.ReactNode
  link?: (d: Discussion) => string
  currentId?: string
  selectable?: boolean
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const list = useDiscussions(filters)
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const [cursor, setCursor] = useResetState(-1, JSON.stringify(filters))
  const selection = useSelection(
    items.map((d) => d.id),
    JSON.stringify(filters)
  )
  const ref = useRef<HTMLDivElement>(null)
  const down = () => setCursor((i) => Math.min(items.length - 1, i + 1))
  const up = () => setCursor((i) => Math.max(0, i - 1))
  const hrefOf = (d: Discussion) => link?.(d) ?? threadLink(d.id)
  useHotkeys(
    {
      [DISCUSSION_KEYS.next]: down,
      [DISCUSSION_KEYS.previous]: up,
      ArrowDown: down,
      ArrowUp: up,
      Enter: () => {
        const d = items[cursor]
        if (d) navigate(hrefOf(d), { state: from ? { from } : undefined })
      },
      ...(selectable
        ? {
            [SHORTCUTS.select]: () => items[cursor] && selection.toggle(items[cursor].id),
            ...(selection.selecting ? { Escape: selection.stop } : {}),
          }
        : {}),
    },
    !!keyboard
  )
  useEffect(() => {
    if (cursor >= 0) ref.current?.querySelectorAll("[data-row-id]")[cursor]?.scrollIntoView({ block: "nearest" })
  }, [cursor])
  return (
    <div ref={ref} className="flex min-w-0 flex-1 flex-col" data-testid="thread-list">
      {list.isPending ? (
        <div aria-busy>
          <ListSkeleton />
        </div>
      ) : list.error && items.length === 0 ? (
        <EmptyView title={<ErrorLine error={list.error} />} />
      ) : items.length === 0 ? (
        <EmptyView testId="list-empty" title={empty} />
      ) : (
        <>
          {selectable && (
            <SelectAllRow selection={selection} total={items.length} label={t`Select all`}>
              <Trans>Select all</Trans>
            </SelectAllRow>
          )}
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list">
            {items.map((d, i) => (
              <ThreadRow
                key={d.id}
                d={d}
                cursor={i === cursor}
                showPage={showPage}
                from={from}
                to={hrefOf(d)}
                current={d.id === currentId}
                check={
                  selectable
                    ? {
                        checked: selection.has(d.id),
                        selecting: selection.selecting || selection.count > 0,
                        onToggle: (range) => selection.toggle(d.id, range),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        </>
      )}
      <LoadMore list={list} />
      {selectable && <DiscussionBulkBar items={items} selection={selection} />}
    </div>
  )
}

export function useViewText(): Record<ThreadView, string> {
  const { t } = useLingui()
  return {
    all: t`All`,
    unanswered: t`Unanswered`,
    pending: t`Waiting for approval`,
    locked: t`Locked`,
    hidden: t`Hidden`,
  }
}
