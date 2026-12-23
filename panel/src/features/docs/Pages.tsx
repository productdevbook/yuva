import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ListFoot, ListFrame, ListTable, type ListColumn } from "@/components/List"
import { Button } from "@/components/ui/button"
import { Stats } from "@/components/Stats"
import { pageLabel } from "@/features/discussions/text"
import { useDocsPages, useDocsSummary, type DocsScope } from "@/features/docs/queries"
import { useShare } from "@/features/docs/share"
import { WINDOWS } from "@/features/docs/useDocsScope"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"

export function Window({ scope }: { scope: DocsScope }) {
  const { t } = useLingui()
  const { set } = useAddress()
  return (
    <Choices
      label={t`Ratings over`}
      value={String(scope.days)}
      options={WINDOWS.map((days) => [String(days), t`${days} days`] as const)}
      onChange={(d) => set({ days: d === "30" ? "" : d })}
    />
  )
}

export function PagesTotals({ scope }: { scope: DocsScope }) {
  const { t, i18n } = useLingui()
  const share = useShare()
  const totals = useDocsSummary(scope).data?.totals
  const number = new Intl.NumberFormat(i18n.locale)
  if (!totals) return null
  return (
    <Stats
      stats={[
        { key: "share", label: t`Found helpful`, value: share(totals) ?? t`No ratings` },
        { key: "feedback", label: t`Feedback`, value: number.format(totals.feedback) },
        { key: "threads", label: t`New discussions`, value: number.format(totals.threads) },
      ]}
    />
  )
}

export function Pages({ scope }: { scope: DocsScope }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const share = useShare()
  const number = new Intl.NumberFormat(i18n.locale)
  const helpful = params.get("sort") === "helpful"
  const query = useDocsPages(scope, helpful ? "helpful" : "activity")
  const rows = (query.data?.pages.flatMap((p) => p.items) ?? []).map((p) => ({ id: `${p.inbox_id} ${p.page}`, ...p }))
  const list = useRows({
    title: t`Pages`,
    rows,
    to: (p) =>
      at("/docs/page", {
        inbox: p.inbox_id,
        url: p.page,
        site: scope.site,
        days: scope.days === 30 ? "" : String(scope.days),
      }),
  })
  const columns: ListColumn<(typeof rows)[number]>[] = [
    {
      key: "page",
      head: t`Page`,
      width: "minmax(0,2fr)",
      main: true,
      cell: (p) => (
        <span className="y-col">
          <b dir="auto" className="y-b5 y-el">
            {pageLabel(p.page, p.title)}
          </b>
          {p.title && (
            <small className="y-mono y-s12 y-q y-el" dir="ltr">
              {pageLabel(p.page)}
            </small>
          )}
        </span>
      ),
    },
    {
      key: "share",
      head: t`Found helpful`,
      width: "130px",
      num: true,
      end: true,
      sort: {
        active: helpful,
        desc: true,
        onSort: () => set({ sort: helpful ? "" : "helpful" }),
      },
      cell: (p) => share(p) ?? "–",
    },
    {
      key: "threads",
      head: t`Open discussions`,
      width: "130px",
      num: true,
      phone: false,
      cell: (p) => number.format(p.open_threads),
    },
  ]
  if (query.isPending) return <RowSkeletons />
  if (query.error && rows.length === 0) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (rows.length === 0)
    return (
      <EmptyPage
        title={<Trans>No pages yet</Trans>}
        text={<Trans>A page appears here with its first rating or question.</Trans>}
      />
    )
  return (
    <ListFrame>
      <ListTable
        label={t`Pages`}
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        to={list.to}
        name={(p) => pageLabel(p.page, p.title)}
        cursorId={list.cursorId}
      />
      {query.hasNextPage && (
        <ListFoot
          range={null}
          page={
            <Button
              variant="outline"
              size="sm"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              <Trans>Show more</Trans>
            </Button>
          }
        />
      )}
    </ListFrame>
  )
}
