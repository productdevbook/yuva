import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { ListError } from "@/components/ListError"
import { ListEmpty, ListFoot, ListFrame, ListTable, type ListColumn } from "@/components/List"
import { Button } from "@/components/ui/button"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { useDiscussions } from "@/features/discussions/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { DiscussionBulk } from "@/features/docs/DiscussionBulk"
import { host } from "@/features/public/kinds"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useRows } from "@/hooks/use-rows"
import type { Discussion } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import type { DiscussionFilters } from "@/lib/keys"

export function Discussions({
  filters,
  empty,
  head,
  onPage,
}: {
  filters: DiscussionFilters
  empty: React.ReactNode
  head?: React.ReactNode
  onPage?: boolean
}) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const nameOf = useAuthorName()
  const query = useDiscussions(filters)
  const rows = query.data?.pages.flatMap((p) => p.items) ?? []
  const list = useRows({
    title: t`Discussions`,
    rows,
    to: (d) => at(`/docs/discussions/${d.id}`),
    scope: JSON.stringify(filters),
    selectable: () => true,
  })
  const run = useBulkRun((id) => rows.find((d) => d.id === id)?.title, list.selection)
  const number = new Intl.NumberFormat(i18n.locale)
  const columns: ListColumn<Discussion>[] = [
    {
      key: "discussion",
      head: t`Discussion`,
      width: "minmax(240px,2fr)",
      main: true,
      cell: (d) => {
        const pending = d.pending_posts ?? 0
        const line = [nameOf(d.author), !onPage && pageLabel(d.page, d.page_title), !onPage && host(d.page)]
          .filter(Boolean)
          .join(" · ")
        return (
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="truncate font-medium">
              {d.title}
            </span>
            <span className="truncate text-[13px] text-ink-quiet">
              {line}
              {pending > 0 && (
                <span className="text-warn">
                  {" · "}
                  <Trans>{pending} waiting for approval</Trans>
                </span>
              )}
            </span>
          </span>
        )
      },
    },
    { key: "state", head: t`Status`, width: "minmax(120px,0.8fr)", end: true, cell: (d) => <DiscussionState d={d} /> },
    {
      key: "replies",
      head: t`Replies`,
      width: "minmax(64px,0.4fr)",
      num: true,
      from: "md",
      phone: false,
      cell: (d) => number.format(d.reply_count),
    },
    {
      key: "votes",
      head: t`Votes`,
      width: "minmax(64px,0.4fr)",
      num: true,
      from: "lg",
      phone: false,
      cell: (d) => number.format(d.votes),
    },
    {
      key: "last",
      head: t`Last activity`,
      width: "minmax(104px,0.7fr)",
      cell: (d) => <span className="text-ink-quiet">{formatRelative(d.last_activity_at, i18n.locale)}</span>,
    },
  ]
  return (
    <>
      <ListFrame>
        {head}
        {query.isPending ? (
          <ListTable label={t`Discussions`} columns={[]} rows={[]} rowKey={String} loading />
        ) : query.error && rows.length === 0 ? (
          <div className="border-t p-4">
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <ListEmpty title={empty} />
        ) : (
          <ListTable
            label={t`Discussions`}
            columns={columns}
            rows={rows}
            rowKey={(d) => d.id}
            to={list.to}
            name={(d) => d.title}
            selection={list.selection}
            cursorId={list.cursorId}
            bulk={<DiscussionBulk rows={rows} selection={list.selection} run={run} />}
          />
        )}
        {rows.length > 0 && (
          <ListFoot
            range={<Plural value={rows.length} one="# discussion" other="# discussions" />}
            page={
              query.hasNextPage && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  <Trans>Show more</Trans>
                </Button>
              )
            }
          />
        )}
      </ListFrame>
      {run.dialog}
    </>
  )
}
