import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, MessagesSquareIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DiscussionState } from "@/features/discussions/DiscussionState"
import { useDiscussions } from "@/features/discussions/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { DiscussionBulk } from "@/features/docs/DiscussionBulk"
import { MoreButton } from "@/features/inbox/MoreButton"
import { Box } from "@/features/public/Box"
import { host } from "@/features/public/kinds"
import { useBulkRun } from "@/features/public/useBulkRun"
import { useGo } from "@/features/public/useGo"
import { useRows } from "@/hooks/use-rows"
import { formatRelative } from "@/lib/format"
import type { DiscussionFilters } from "@/lib/keys"
import { cn } from "@/lib/utils"

export function Discussions({
  filters,
  empty,
  bar,
  side,
  onPage,
}: {
  filters: DiscussionFilters
  empty: React.ReactNode
  bar?: React.ReactNode
  side?: React.ReactNode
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
  const { selection, cursorId } = list
  return (
    <>
      {selection.count > 0 && <DiscussionBulk rows={rows} selection={selection} run={run} />}
      <Box bar={bar} side={side} label={t`Discussions`}>
        {query.isPending ? (
          <RowSkeletons />
        ) : query.error && rows.length === 0 ? (
          <ListError error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyPage title={empty} />
        ) : (
          <Table
            aria-label={t`Discussions`}
            className="[&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th]:h-9 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:ps-4 [&_th:last-child]:pe-4"
          >
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={t`Select all shown`}
                    checked={selection.all}
                    indeterminate={selection.count > 0 && !selection.all}
                    onCheckedChange={selection.toggleAll}
                  />
                </TableHead>
                <TableHead>
                  <Trans>Discussion</Trans>
                </TableHead>
                <TableHead className="max-sm:hidden">
                  <Trans>Status</Trans>
                </TableHead>
                <TableHead className="text-end max-md:hidden">
                  <Trans>Votes</Trans>
                </TableHead>
                <TableHead className="text-end max-md:hidden">
                  <Trans>Replies</Trans>
                </TableHead>
                <TableHead className="text-end">
                  <Trans>Last activity</Trans>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((d) => {
                const Icon = d.locked ? LockIcon : MessagesSquareIcon
                const pending = d.pending_posts ?? 0
                return (
                  <TableRow
                    key={d.id}
                    data-row-id={d.id}
                    data-state={selection.has(d.id) ? "selected" : undefined}
                    className={cn("relative", cursorId === d.id && "bg-muted", pending > 0 && "bg-warn/5")}
                  >
                    <TableCell className="relative z-1">
                      <Checkbox
                        aria-label={t`Select ${d.title}`}
                        checked={selection.has(d.id)}
                        onCheckedChange={(_, { event }) =>
                          selection.toggle(d.id, event instanceof MouseEvent && event.shiftKey)
                        }
                      />
                    </TableCell>
                    <TableCell className="w-full max-w-0">
                      <span className="flex items-start gap-2">
                        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <Link
                            to={list.to(d)}
                            dir="auto"
                            className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                          >
                            {d.title}
                          </Link>
                          <span className="truncate text-xs text-muted-foreground">
                            {[nameOf(d.author), !onPage && pageLabel(d.page, d.page_title), !onPage && host(d.page)]
                              .filter(Boolean)
                              .join(" · ")}
                            {pending > 0 && (
                              <span className="text-warn">
                                {" · "}
                                <Trans>{pending} waiting for approval</Trans>
                              </span>
                            )}
                          </span>
                          <span className="sm:hidden">
                            <DiscussionState d={d} />
                          </span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="max-sm:hidden">
                      <DiscussionState d={d} />
                    </TableCell>
                    <TableCell className="text-end tabular-nums max-md:hidden">{number.format(d.votes)}</TableCell>
                    <TableCell className="text-end tabular-nums max-md:hidden">
                      {number.format(d.reply_count)}
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap text-muted-foreground">
                      {formatRelative(d.last_activity_at, i18n.locale)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Box>
      <MoreButton query={query} />
      {run.dialog}
    </>
  )
}
