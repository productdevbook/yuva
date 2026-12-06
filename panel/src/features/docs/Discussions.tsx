import { useLingui } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable } from "@/components/RowTable"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { useDiscussions } from "@/features/discussions/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { DiscussionBulk } from "@/features/docs/DiscussionBulk"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useRows } from "@/hooks/use-rows"
import { formatShort } from "@/lib/format"
import type { DiscussionFilters } from "@/lib/keys"

export function Discussions({
  filters,
  empty,
  tools,
  onPage,
}: {
  filters: DiscussionFilters
  empty: React.ReactNode
  tools?: React.ReactNode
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
  return (
    <>
      {list.selection.count > 0 ? <DiscussionBulk rows={rows} selection={list.selection} run={run} /> : tools}
      {query.isPending ? (
        <RowSkeletons />
      ) : query.error && rows.length === 0 ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyPage title={empty} />
      ) : (
        <RowTable
          list={list}
          head={t`Discussion`}
          name={(d) => d.title}
          about={(d) => [nameOf(d.author), !onPage && pageLabel(d.page, d.page_title)].filter(Boolean).join(" · ")}
          inboxOf={onPage ? undefined : (d) => d.inbox_id}
          columns={[
            { key: "state", head: t`State`, text: true, from: "sm", cell: (d) => <DiscussionState d={d} /> },
            { key: "replies", head: t`Replies`, from: "md", cell: (d) => number.format(d.reply_count) },
            { key: "votes", head: t`Votes`, from: "lg", cell: (d) => number.format(d.votes) },
            { key: "last", head: t`Last activity`, cell: (d) => formatShort(d.last_activity_at, i18n.locale) },
          ]}
        />
      )}
      <MoreButton query={query} />
      {run.dialog}
    </>
  )
}
