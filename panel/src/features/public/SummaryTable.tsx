import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { ProductMark } from "@/components/ProductMark"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { host, KIND_ICON, useKindName } from "@/features/public/kinds"
import { pageName } from "@/features/public/PublicNav"
import { PublishState } from "@/features/public/PublishState"
import { isPublished, PUBLIC_ROOT, publicKey, type PublicItem } from "@/features/public/usePublicPages"
import { usePageViews } from "@/features/public/usePageViews"
import type { Reports } from "@/features/public/useSummary"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

function About({ item }: { item: PublicItem }) {
  switch (item.kind) {
    case "help":
      return <Plural value={item.page.counts.articles} one="# article" other="# articles" />
    case "updates":
      return <Plural value={item.page.counts.entries} one="# post" other="# posts" />
    case "roadmap":
      return <Plural value={item.page.counts.ideas} one="# idea" other="# ideas" />
    case "docs":
      return <Plural value={item.page.pages} one="# page" other="# pages" />
    case "status":
      return null
  }
}

function Reads({ item, reports }: { item: PublicItem; reports: Reports }) {
  const { i18n } = useLingui()
  const property = item.kind === "updates" || item.kind === "roadmap" ? item.page.analytics_property_id : undefined
  const seen = usePageViews([property])
  const views = item.kind === "help" ? reports.get(item.page.id)?.views : seen
  return views === undefined ? "—" : new Intl.NumberFormat(i18n.locale).format(views)
}

function Waiting({ item, reports }: { item: PublicItem; reports: Reports }) {
  const parts: React.ReactNode[] = []
  if (item.kind === "help") {
    const drafts = item.page.counts.articles - item.page.counts.published_articles
    const gaps = reports.get(item.page.id)?.no_result_queries.length ?? 0
    if (item.page.counts.articles === 0) parts.push(<Trans key="first">Write the first article</Trans>)
    if (drafts > 0) parts.push(<Plural key="d" value={drafts} one="# draft" other="# drafts" />)
    if (gaps > 0)
      parts.push(<Plural key="g" value={gaps} one="# search without a result" other="# searches without a result" />)
  } else if (item.kind === "updates") {
    const drafts = item.page.counts.entries - item.page.counts.published - item.page.counts.scheduled
    if (drafts > 0) parts.push(<Plural key="d" value={drafts} one="# draft" other="# drafts" />)
  } else if (item.kind === "roadmap") {
    if (item.page.counts.pending > 0)
      parts.push(
        <Plural
          key="p"
          value={item.page.counts.pending}
          one="# idea waits for approval"
          other="# ideas wait for approval"
        />
      )
  } else if (item.kind === "docs") {
    if (item.page.unanswered_threads > 0)
      parts.push(
        <Plural
          key="u"
          value={item.page.unanswered_threads}
          one="# unanswered discussion"
          other="# unanswered discussions"
        />
      )
    if (item.page.pending_posts > 0)
      parts.push(
        <Plural key="p" value={item.page.pending_posts} one="# waits for approval" other="# wait for approval" />
      )
  } else if (item.page.state !== "operational") {
    return (
      <span className="font-medium text-warn">
        <Trans>Something is not working</Trans>
      </span>
    )
  }
  if (parts.length === 0)
    return (
      <span className="text-muted-foreground">
        <Trans>Nothing waiting</Trans>
      </span>
    )
  return <span className="font-medium">{parts.flatMap((p, i) => (i ? [" · ", p] : [p]))}</span>
}

export function SummaryTable({ items, reports }: { items: PublicItem[]; reports: Reports }) {
  const { t, i18n } = useLingui()
  const products = useProducts()
  const kind = useKindName()
  const hide = "max-md:hidden"
  return (
    <TableBox>
      <Table aria-label={t`Public pages`}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Page</Trans>
            </TableHead>
            <TableHead className="max-sm:hidden">
              <Trans>Status</Trans>
            </TableHead>
            <TableHead className={hide}>
              <Trans>Waiting</Trans>
            </TableHead>
            <TableHead className={cn("text-end", hide)}>
              <Trans>Reads, 30 days</Trans>
            </TableHead>
            <TableHead className={cn("text-end", hide)}>
              <Trans>Updated</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const Icon = KIND_ICON[item.kind]
            const product = productOf(products, item.page.inbox_id)
            const url = item.kind === "docs" ? item.page.origin : item.page.url
            const updated = item.kind === "docs" ? undefined : item.page.updated_at
            return (
              <TableRow key={publicKey(item)} className="relative">
                <TableCell className="w-full max-w-0">
                  <span className="flex items-start gap-3">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-col">
                      <Link
                        to={scoped(PUBLIC_ROOT[item.kind], item.page.inbox_id)}
                        dir="auto"
                        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      >
                        {pageName(item)}
                      </Link>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {product && <ProductMark inbox={product.inbox} size="sm" />}
                        <span className="truncate">
                          {kind[item.kind]} · <span dir="ltr">{host(url)}</span>
                          {item.kind !== "status" && (
                            <>
                              {" · "}
                              <About item={item} />
                            </>
                          )}
                        </span>
                      </span>
                      <span className="mt-1 text-xs md:hidden">
                        <Waiting item={item} reports={reports} />
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className="max-sm:hidden">
                  <PublishState published={isPublished(item)} />
                </TableCell>
                <TableCell className={cn("whitespace-nowrap", hide)}>
                  <Waiting item={item} reports={reports} />
                </TableCell>
                <TableCell className={cn("text-end tabular-nums", hide)}>
                  <Reads item={item} reports={reports} />
                </TableCell>
                <TableCell className={cn("text-end whitespace-nowrap text-muted-foreground", hide)}>
                  {updated ? formatRelative(updated, i18n.locale) : "—"}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}
