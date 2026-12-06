import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable } from "@/components/RowTable"
import { Stats } from "@/components/Stats"
import { pageLabel } from "@/features/discussions/text"
import { useDocsPages, useDocsSummary, type DocsScope } from "@/features/docs/queries"
import { useShare } from "@/features/docs/share"
import { WINDOWS } from "@/features/docs/useDocsScope"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"
import type { DocsPageSort } from "@/lib/api"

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

export function Pages({ scope, sites }: { scope: DocsScope; sites: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const { at } = useGo()
  const share = useShare()
  const number = new Intl.NumberFormat(i18n.locale)
  const sorts: [DocsPageSort, string][] = [
    ["activity", t`Most active`],
    ["helpful", t`Most helpful`],
    ["up", t`Most liked`],
    ["down", t`Most disliked`],
  ]
  const sort = sorts.find(([s]) => s === params.get("sort"))?.[0] ?? "activity"
  const query = useDocsPages(scope, sort)
  const summary = useDocsSummary(scope)
  const totals = summary.data?.totals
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
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Window scope={scope} />
        <div className="w-40">
          <PickSelect
            label={t`Sort`}
            value={sort}
            options={sorts}
            onChange={(s) => set({ sort: s === "activity" ? "" : s })}
          />
        </div>
        {sites}
      </div>
      {totals && (
        <Stats
          stats={[
            { key: "share", label: t`Found helpful`, value: share(totals) ?? t`No ratings` },
            { key: "feedback", label: t`Feedback`, value: number.format(totals.feedback) },
            { key: "threads", label: t`New discussions`, value: number.format(totals.threads) },
          ]}
        />
      )}
      {query.isPending ? (
        <RowSkeletons />
      ) : query.error && rows.length === 0 ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyPage
          title={<Trans>No pages yet</Trans>}
          text={<Trans>A page appears here with its first rating or question.</Trans>}
        />
      ) : (
        <RowTable
          list={list}
          head={t`Page`}
          name={(p) => pageLabel(p.page, p.title)}
          about={(p) => p.title && pageLabel(p.page)}
          inboxOf={(p) => p.inbox_id}
          columns={[
            { key: "share", head: t`Found helpful`, cell: share },
            {
              key: "ratings",
              head: t`Ratings`,
              from: "md",
              cell: (p) => p.up + p.down > 0 && number.format(p.up + p.down),
            },
            {
              key: "feedback",
              head: t`Open feedback`,
              from: "md",
              cell: (p) => p.open_feedback > 0 && number.format(p.open_feedback),
            },
            {
              key: "threads",
              head: t`Open discussions`,
              from: "sm",
              cell: (p) => p.open_threads > 0 && number.format(p.open_threads),
            },
            {
              key: "pending",
              head: t`Waiting for approval`,
              from: "lg",
              cell: (p) => p.pending_posts > 0 && number.format(p.pending_posts),
            },
          ]}
        />
      )}
      <MoreButton query={query} />
    </>
  )
}
