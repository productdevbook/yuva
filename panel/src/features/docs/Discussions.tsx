import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { ListError } from "@/components/ListError"
import { ListEmpty, ListFoot, ListFrame, ListTable, type ListColumn } from "@/components/List"
import { Button } from "@/components/ui/button"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { useDiscussions } from "@/features/discussions/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { DiscussionBulk } from "@/features/docs/DiscussionBulk"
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
      width: "minmax(0,2.4fr)",
      main: true,
      cell: (d) => {
        const pending = d.pending_posts ?? 0
        return (
          <span className="y-col">
            <b dir="auto" className="y-b5 y-el">
              {d.title}
            </b>
            <small className="y-s12 y-q y-el">
              {onPage ? (
                nameOf(d.author)
              ) : (
                <span className="y-mono" dir="ltr">
                  {pageLabel(d.page)}
                </span>
              )}
              {pending > 0 && (
                <span className="y-tn-wa">
                  {" · "}
                  <Trans>{pending} waiting for approval</Trans>
                </span>
              )}
            </small>
          </span>
        )
      },
    },
    { key: "state", head: t`Status`, width: "150px", end: true, cell: (d) => <DiscussionState d={d} /> },
    {
      key: "replies",
      head: t`Replies`,
      width: "80px",
      num: true,
      phone: false,
      cell: (d) => number.format(d.reply_count),
    },
    {
      key: "last",
      head: t`Last activity`,
      width: "130px",
      phone: false,
      cell: (d) => formatRelative(d.last_activity_at, i18n.locale),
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
