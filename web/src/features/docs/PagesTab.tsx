import { Trans, useLingui } from "@lingui/react/macro"
import { productColor } from "@/components/common/productColor"
import {
  ExternalLinkIcon,
  HourglassIcon,
  MessageSquareTextIcon,
  MessagesSquareIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "lucide-react"
import { useEffect, useRef } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"

import { ContactAvatar, Dot, ErrorLine, InboxMark, Stat, Stats } from "@/components/common"
import { DailyChart, zeroFill } from "@/components/common/DailyChart"
import { DetailLayout, DetailTitle } from "@/components/common/DetailLayout"
import { EmptyRow, EmptyView } from "@/components/common/EmptyView"
import { ListDetail } from "@/components/common/ListDetail"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { PropertiesPanel, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { ToneChip } from "@/components/common/ToneChip"
import { DISCUSSION_KEYS } from "@/components/common/shortcuts"
import { formatShort, useEnumText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import type { ChartConfig } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useAnalytics } from "@/features/analytics/queries"
import { CategoryChip } from "@/features/conversation/Feedback"
import { ThreadList } from "@/features/docs/discussions/DiscussionsPane"
import { pageLabel, PageRatingMark } from "@/features/docs/PageContext"
import {
  docsPageLink,
  useDocsDays,
  useDocsHref,
  useDocsPage,
  useDocsPages,
  useDocsSort,
  useDocsSummary,
} from "@/features/docs/queries"
import { usePickedSite } from "@/features/docs/Toolbar"
import { useProductInbox } from "@/lib/products"
import { useConversations } from "@/features/inbox/queries"
import { Card, Section } from "@/components/common/FormParts"
import type { AnalyticsFilter, ConversationListItem, DocsPage, DocsPageDay } from "@/lib/api"
import type { DocsDays } from "@/lib/keys"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { useResetState } from "@/hooks/use-reset-state"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export const GUIDE_URL = "https://github.com/productdevbook/yuva/blob/main/docs/documentation-pages.md"

function ShareBar({ up, down, className }: { up: number; down: number; className?: string }) {
  const rated = up + down
  return (
    <span
      className={cn("flex h-1 overflow-hidden rounded-full", rated ? "gap-px" : "bg-muted", className)}
      aria-hidden
      data-testid="share-bar"
    >
      {rated > 0 && (
        <>
          {up > 0 && <span className="rounded-full bg-ok" style={{ width: `${(up / rated) * 100}%` }} />}
          {down > 0 && <span className="flex-1 rounded-full bg-bad" />}
        </>
      )}
    </span>
  )
}

function helpfulShare(p: { up: number; down: number }, locale: string) {
  const rated = p.up + p.down
  return rated ? new Intl.NumberFormat(locale, { style: "percent" }).format(p.up / rated) : "–"
}

function Count({
  n,
  icon: Icon,
  label,
  className,
}: {
  n: number
  icon: React.ComponentType<{ className?: string }>
  label: string
  className?: string
}) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1 tabular-nums", n === 0 && "opacity-45", className)}
      title={label}
    >
      <Icon className="size-3.5" />
      <span className="sr-only">{label}</span>
      <span aria-hidden>{n}</span>
    </span>
  )
}

function PageRow({
  p,
  current,
  cursor,
  inboxColor,
}: {
  p: DocsPage
  current: boolean
  cursor: boolean
  inboxColor?: string
}) {
  const href = useDocsHref()
  const { t, i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const share = helpfulShare(p, i18n.locale)
  const [up, down, feedback, threads, pending] = [p.up, p.down, p.open_feedback, p.open_threads, p.pending_posts].map(
    (n) => fmt.format(n)
  )
  const rated = p.up + p.down
  const low = rated > 0 && p.up / rated < 0.7
  return (
    <ListRow
      to={href(docsPageLink(p.inbox_id, p.page))}
      rowId={`${p.inbox_id} ${p.page}`}
      current={current}
      cursor={cursor}
      testId="docs-row"
      icon={inboxColor ? <Dot color={inboxColor} className="size-1.75 shrink-0 rounded-xs" /> : undefined}
      title={p.title || pageLabel(p.page)}
      secondary={<span dir="ltr">{pageLabel(p.page)}</span>}
      labels={
        <>
          <ShareBar up={p.up} down={p.down} className="h-2 w-16 shrink-0" />
          <span
            className={cn("w-10 text-end text-caption tabular-nums", rated === 0 ? "text-faint" : low && "text-bad")}
            title={t`${share} helpful`}
            data-testid="helpful-share"
          >
            <span className="sr-only">{t`${share} helpful`}</span>
            <span aria-hidden>{share}</span>
          </span>
          <Count n={p.up} icon={ThumbsUpIcon} label={t`${up} helpful`} className="text-ok" />
          <Count n={p.down} icon={ThumbsDownIcon} label={t`${down} not helpful`} className="text-bad" />
          <Count
            n={p.open_feedback}
            icon={MessageSquareTextIcon}
            label={t`${feedback} open feedback`}
            className={p.open_feedback ? "text-brand" : undefined}
          />
          <Count
            n={p.open_threads}
            icon={MessagesSquareIcon}
            label={t`${threads} open discussions`}
            className={p.unanswered_threads ? "text-brand" : undefined}
          />
        </>
      }
      meta={
        p.pending_posts > 0 && (
          <ToneChip tone="warn">
            <span className="inline-flex items-center gap-1" title={t`${pending} posts waiting for approval`}>
              <HourglassIcon aria-hidden className="size-3" />
              {pending}
            </span>
          </ToneChip>
        )
      }
    />
  )
}

function SummaryStats({ inboxId, site, days }: { inboxId: string; site: string; days: DocsDays }) {
  const { t, i18n } = useLingui()
  const summary = useDocsSummary(inboxId, site, days)
  const totals = summary.data?.totals
  if (summary.isPending) return <Skeleton className="m-4 h-16" aria-busy="true" />
  if (!totals) return null
  const fmt = new Intl.NumberFormat(i18n.locale)
  const [up, down] = [totals.up, totals.down].map((n) => fmt.format(n))
  return (
    <Stats testId="docs-summary">
      <Stat
        label={t`helpful share`}
        value={helpfulShare(totals, i18n.locale)}
        hint={totals.up + totals.down > 0 ? `${t`${up} helpful`} · ${t`${down} not helpful`}` : undefined}
      />
      <Stat label={t`feedback`} value={fmt.format(totals.feedback)} />
      <Stat label={t`new discussions`} value={fmt.format(totals.threads)} />
      <Stat
        label={t`waiting for approval`}
        value={fmt.format(totals.pending_posts)}
        tone={totals.pending_posts ? "brand" : undefined}
      />
    </Stats>
  )
}

function useRatingConfig(): ChartConfig {
  const { t } = useLingui()
  return {
    up: { label: t`Helpful`, color: "var(--ok)" },
    down: { label: t`Not helpful`, color: "var(--bad)" },
  }
}

function Days({ days, window }: { days: DocsPageDay[]; window: number }) {
  const config = useRatingConfig()
  if (!days.some((d) => d.up + d.down > 0)) {
    return (
      <Card flush>
        <EmptyRow>
          <Trans>No ratings in this window.</Trans>
        </EmptyRow>
      </Card>
    )
  }
  return (
    <Card>
      <DailyChart rows={zeroFill(days, window, { up: 0, down: 0 })} config={config} stacked testId="docs-days" />
    </Card>
  )
}

function ConversationRow({ c }: { c: ConversationListItem }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const name = c.contact.name || c.contact.email || t`Visitor`
  return (
    <li>
      <Link
        to={`/inbox/${c.id}`}
        className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted"
        data-testid="docs-conversation"
      >
        <ContactAvatar id={c.contact_id} name={name} className="size-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-body font-medium">{name}</span>
            <time className="shrink-0 text-caption text-faint" dateTime={c.last_activity_at}>
              {formatShort(c.last_activity_at, i18n.locale)}
            </time>
          </span>
          <span className="flex items-center gap-2 text-small">
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.last_message?.text || c.subject}</span>
            {c.feedback?.rating && <PageRatingMark rating={c.feedback.rating} />}
            {c.feedback?.category && c.feedback.category !== "other" && (
              <CategoryChip category={c.feedback.category} inboxId={c.inbox_id} />
            )}
            <span className={cn("shrink-0 text-caption", c.status === "open" ? "text-brand" : "text-faint")}>
              {text.statusOf(c.status, c.kind)}
            </span>
          </span>
        </span>
      </Link>
    </li>
  )
}

function Conversations({
  inboxId,
  page,
  kind,
  empty,
  title,
}: {
  inboxId: string
  page: string
  kind: "feedback" | "conversation"
  empty: React.ReactNode
  title: React.ReactNode
}) {
  const list = useConversations({ inbox_id: inboxId, page, kind: [kind] })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Section title={title}>
      <Card flush data-testid={`docs-${kind}`}>
        {list.isPending ? (
          <ListSkeleton rows={1} />
        ) : list.error ? (
          <ErrorLine error={list.error} className="p-4" />
        ) : items.length === 0 ? (
          <EmptyRow>{empty}</EmptyRow>
        ) : (
          <ul className="divide-y">
            {items.map((c) => (
              <ConversationRow key={c.id} c={c} />
            ))}
          </ul>
        )}
        {list.hasNextPage && (
          <div className="flex justify-center border-t p-2">
            <Button
              variant="plain"
              size="bar"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
      </Card>
    </Section>
  )
}

function hostMatches(domain: string, host: string) {
  const d = domain.toLowerCase()
  return d.startsWith("*.") ? host.endsWith(d.slice(1)) : host === d
}

function PageTraffic({
  inboxId,
  page,
  days,
  ratings,
}: {
  inboxId: string
  page: string
  days: DocsDays
  ratings: number
}) {
  const { t, i18n } = useLingui()
  const url = URL.canParse(page) ? new URL(page) : null
  const host = url?.hostname.toLowerCase() ?? ""
  const linked = (useAnalyticsProperties().data?.items ?? []).filter((p) => p.inbox_id === inboxId)
  const property = linked.find((p) => p.domains.some((d) => hostMatches(d, host))) ?? linked[0]
  const period = `${days}d` as const
  const filters: AnalyticsFilter[] = [
    { dimension: "page", op: "is", values: [url?.pathname ?? ""] },
    { dimension: "hostname", op: "is", values: [host] },
  ]
  const q = useAnalytics(property?.id ?? "", { metrics: ["pageviews", "visitors"], range: { period }, filters }, !!url)
  if (!property || !url) return null
  const fmt = new Intl.NumberFormat(i18n.locale)
  const views = q.data?.totals.pageviews ?? 0
  const visitors = q.data?.totals.visitors ?? 0
  const rate =
    views > 0 ? new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format((ratings / views) * 1000) : "–"
  const search = new URLSearchParams([
    ["period", period],
    ["f", `page:is:${url.pathname}`],
    ["f", `hostname:is:${host}`],
  ])
  return (
    <Section
      title={<Trans>Views</Trans>}
      action={
        <Link
          to={`/analytics/${property.id}/pages?${search}`}
          className="text-small text-brand underline-offset-4 hover:underline"
          data-testid="docs-page-analytics"
        >
          <Trans>Open in Analytics</Trans>
        </Link>
      }
    >
      {q.isPending ? (
        <ListSkeleton rows={2} />
      ) : q.error ? (
        <ErrorLine error={q.error} />
      ) : (
        <Stats testId="docs-page-traffic">
          <Stat value={fmt.format(views)} label={t`views`} />
          <Stat value={fmt.format(visitors)} label={t`visitors`} />
          <Stat value={rate} label={t`ratings per 1,000 views`} />
        </Stats>
      )}
    </Section>
  )
}

function PageDetail({
  inboxId,
  page,
  sheetHref,
}: {
  inboxId: string
  page: string
  sheetHref: (id: string) => string
}) {
  const { t, i18n } = useLingui()
  const [days] = useDocsDays()
  const site = usePickedSite("")
  const detail = useDocsPage(inboxId, page, site, days)
  const inbox = (useInboxes().data ?? []).find((i) => i.id === inboxId)
  const d = detail.data?.page
  const fmt = new Intl.NumberFormat(i18n.locale)
  const panel = d && (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false} className="max-panes:hidden">
      <PropertyGroup title={t`Page`}>
        {inbox && (
          <PropertyRow
            label={t`Product`}
            value={
              <span className="inline-flex items-center gap-1.5">
                <InboxMark name={inbox.name} color={productColor(inbox)} className="size-4 text-nano" />
                {inbox.name}
              </span>
            }
          />
        )}
        <PropertyRow
          label={t`Address`}
          value={
            <a
              href={page}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-1 underline-offset-4 hover:underline"
              dir="ltr"
              data-testid="docs-page-url"
            >
              <span className="truncate">{page}</span>
              <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-faint" />
            </a>
          }
          title={page}
        />
      </PropertyGroup>
      <PropertyGroup title={t`Ratings`}>
        <PropertyRow label={t`Helpful`} value={fmt.format(d.up)} tone="ok" />
        <PropertyRow label={t`Not helpful`} value={fmt.format(d.down)} tone={d.down ? "bad" : undefined} />
        <PropertyRow label={t`Helpful share`} value={helpfulShare(d, i18n.locale)} />
      </PropertyGroup>
      <PropertyGroup title={t`Open`}>
        <PropertyRow label={t`Feedback`} value={fmt.format(d.open_feedback)} />
        <PropertyRow label={t`Discussions`} value={fmt.format(d.open_threads)} />
        <PropertyRow
          label={t`Waiting for approval`}
          value={fmt.format(d.pending_posts)}
          tone={d.pending_posts ? "warn" : undefined}
        />
      </PropertyGroup>
    </PropertiesPanel>
  )
  return (
    <DetailLayout pane panel={panel} testId="docs-page">
      <div className="pb-page-end flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 phone:p-3">
        <div className="flex flex-col gap-1">
          <DetailTitle value={d?.title || pageLabel(page)} />
          {!d && (
            <a
              href={page}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-1 break-all text-small text-muted-foreground underline-offset-4 hover:underline"
              dir="ltr"
            >
              {page}
            </a>
          )}
        </div>
        {detail.isPending && <ListSkeleton rows={2} />}
        <ErrorLine error={detail.error} />
        {d && (
          <>
            <Stats testId="docs-tiles">
              <Stat label={t`helpful share`} value={helpfulShare(d, i18n.locale)} />
              <Stat label={t`open feedback`} value={fmt.format(d.open_feedback)} />
              <Stat label={t`open discussions`} value={fmt.format(d.open_threads)} />
              <Stat
                label={t`waiting for approval`}
                value={fmt.format(d.pending_posts)}
                tone={d.pending_posts ? "brand" : undefined}
              />
            </Stats>
            <PageTraffic inboxId={inboxId} page={page} days={days} ratings={d.up + d.down} />
            <Section title={<Trans>Ratings per day</Trans>}>
              <Days days={detail.data?.days ?? []} window={days} />
            </Section>
            <Section title={<Trans>Discussions</Trans>}>
              <ThreadList
                filters={{ inbox_id: inboxId, page }}
                showPage={false}
                link={(x) => sheetHref(x.id)}
                empty={<Trans>No discussions on this page yet.</Trans>}
              />
            </Section>
            <Conversations
              inboxId={inboxId}
              page={page}
              kind="conversation"
              title={<Trans>Conversations</Trans>}
              empty={<Trans>No conversations from this page.</Trans>}
            />
            <Conversations
              inboxId={inboxId}
              page={page}
              kind="feedback"
              title={<Trans>Feedback</Trans>}
              empty={<Trans>No feedback from this page.</Trans>}
            />
          </>
        )}
      </div>
    </DetailLayout>
  )
}

function DocsEmpty() {
  const steps = [
    {
      title: <Trans>Add the two elements under every docs page</Trans>,
      text: (
        <Trans>
          Pick a chat channel of the product and paste the snippet. Ratings and questions land in its inbox.
        </Trans>
      ),
    },
    {
      title: <Trans>Decide who may write in discussions</Trans>,
      text: (
        <Trans>A new reader’s first post waits for your approval. You can change this in the inbox settings.</Trans>
      ),
    },
    {
      title: <Trans>Open a page of your docs</Trans>,
      text: <Trans>The first rating makes the page appear here.</Trans>,
    },
  ]
  return (
    <div className="flex flex-col" data-testid="docs-empty">
      <EmptyView
        look="hero"
        title={<Trans>No pages yet</Trans>}
        text={
          <Trans>
            Docs are the pages you keep on your own site and host yourself. Once Yuva’s two elements are on them, every
            page shows up here with its ratings, feedback and discussions.
          </Trans>
        }
        action={
          <Button
            variant="line"
            size="action"
            render={<a href={GUIDE_URL} target="_blank" rel="noreferrer" />}
            data-testid="docs-guide"
          >
            <Trans>Read the guide</Trans>
            <ExternalLinkIcon className="text-faint" />
          </Button>
        }
      />
      <ol className="m-0 mx-auto flex w-full max-w-reading list-none flex-col gap-3 p-4 pt-0">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="grid size-5.5 shrink-0 place-items-center rounded-full bg-raise text-small font-medium text-fg2">
              {i + 1}
            </span>
            <span className="flex flex-col">
              <span className="font-medium">{s.title}</span>
              <span className="text-small text-muted-foreground">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 px-4 pb-4 text-center text-small text-muted-foreground">
        <Trans>
          Pages live on your own site. Articles hosted by Yuva are in{" "}
          <Link to="/knowledge" className="text-fg2 underline-offset-4 hover:underline">
            Help center
          </Link>
          .
        </Trans>
      </p>
    </div>
  )
}

export function PagesTab({ sheetHref, sheetOpen }: { sheetHref: (id: string) => string; sheetOpen: boolean }) {
  const href = useDocsHref()
  const { t } = useLingui()
  const navigate = useNavigate()
  const phone = useIsPhone()
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const inboxId = useProductInbox()
  const [days] = useDocsDays()
  const [sort] = useDocsSort()
  const site = usePickedSite(inboxId)
  const inboxes = useInboxes().data ?? []
  const colors = new Map(inboxes.map((i) => [i.id, i.branding.color]))
  const pages = useDocsPages(inboxId, site, days, sort)
  const items = pages.data?.pages.flatMap((p) => p.items) ?? []
  const pickedInbox = pathname === "/docs/page" ? params.get("inbox") : null
  const pickedUrl = pathname === "/docs/page" ? params.get("url") : null
  const hasPick = !!pickedInbox && !!pickedUrl
  const first = items[0]
  const selected = hasPick
    ? { inbox: pickedInbox, url: pickedUrl }
    : !phone && first
      ? { inbox: first.inbox_id, url: first.page }
      : null
  const [cursor, setCursor] = useResetState(-1, JSON.stringify([inboxId, site, days, sort]))
  const list = useRef<HTMLUListElement>(null)
  const down = () => setCursor((i) => Math.min(items.length - 1, i + 1))
  const up = () => setCursor((i) => Math.max(0, i - 1))
  useHotkeys(
    {
      [DISCUSSION_KEYS.next]: down,
      [DISCUSSION_KEYS.previous]: up,
      ArrowDown: down,
      ArrowUp: up,
      Enter: () => {
        const p = items[cursor]
        if (p) navigate(href(docsPageLink(p.inbox_id, p.page)))
      },
    },
    !sheetOpen && items.length > 0
  )
  useEffect(() => {
    if (cursor >= 0)
      list.current?.querySelectorAll("[data-testid=docs-row]")[cursor]?.scrollIntoView({ block: "nearest" })
  }, [cursor])

  if (pages.error)
    return (
      <EmptyView
        title={<ErrorLine error={pages.error} />}
        action={
          <Button variant="line" size="bar" onClick={() => void pages.refetch()}>
            <Trans>Try again</Trans>
          </Button>
        }
      />
    )
  if (!pages.isPending && items.length === 0 && !hasPick) return <DocsEmpty />
  const currentKey = selected ? `${selected.inbox} ${selected.url}` : ""
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <SummaryStats inboxId={inboxId} site={site} days={days} />
      <ListDetail
        testId="docs-pages"
        open={!!selected}
        back={{ label: t`Pages`, to: href("/docs") }}
        list={
          <>
            <ul
              ref={list}
              className="m-0 flex list-none flex-col p-0"
              aria-label={t`Documentation pages`}
              aria-busy={pages.isPending}
              data-testid="list"
            >
              {pages.isPending ? (
                <ListSkeleton />
              ) : (
                items.map((p, i) => (
                  <PageRow
                    key={`${p.inbox_id} ${p.page}`}
                    p={p}
                    current={`${p.inbox_id} ${p.page}` === currentKey}
                    cursor={i === cursor}
                    inboxColor={inboxes.length > 1 && !inboxId ? colors.get(p.inbox_id) : undefined}
                  />
                ))
              )}
            </ul>
            {pages.hasNextPage && (
              <div className="flex justify-center border-t border-hairline p-3">
                <Button
                  variant="line"
                  size="bar"
                  onClick={() => void pages.fetchNextPage()}
                  disabled={pages.isFetchingNextPage}
                >
                  <Trans>Load more</Trans>
                </Button>
              </div>
            )}
          </>
        }
        detail={
          selected && (
            <PageDetail
              inboxId={selected.inbox}
              page={selected.url}
              sheetHref={sheetHref}
              key={`${selected.inbox} ${selected.url}`}
            />
          )
        }
        empty={<EmptyView title={<Trans>Pick a page to see its ratings, discussions and questions.</Trans>} />}
      />
    </div>
  )
}
