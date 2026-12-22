import { Plural, Trans, useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  FilePenLineIcon,
  LightbulbIcon,
  MessageSquareTextIcon,
  MessagesSquareIcon,
  SearchXIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { scoped } from "@/app/places"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { articleLink } from "@/features/help/centerQueries"
import { entryTitle, useFailureText } from "@/features/changelog/text"
import { Box, BoxRow, BoxRows } from "@/features/public/Box"
import { host } from "@/features/public/kinds"
import { pageName } from "@/features/public/PublicNav"
import type { useSummary } from "@/features/public/useSummary"
import { useStatusText } from "@/features/status/text"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"

const SCRUBBED = "(scrubbed)"

type Row = {
  key: string
  icon: React.ReactNode
  tone?: "warn" | "late"
  title: React.ReactNode
  text: React.ReactNode
  to: string
  action: React.ReactNode
}

function Where({ inbox, children }: { inbox: string; children: React.ReactNode }) {
  const product = productOf(useProducts(), inbox)
  return (
    <span className="inline-flex items-center gap-1.5">
      {product && <ProductMark inbox={product.inbox} size="sm" />}
      {children}
    </span>
  )
}

export function SummaryWaiting({ data }: { data: ReturnType<typeof useSummary> }) {
  const { t, i18n } = useLingui()
  const status = useStatusText()
  const failure = useFailureText()
  const number = new Intl.NumberFormat(i18n.locale)
  const rows: Row[] = []
  for (const { page, incident } of data.incidents)
    rows.push({
      key: `incident:${incident.id}`,
      icon: <ActivityIcon />,
      tone: "late",
      title: <Trans>“{incident.title}” is still open</Trans>,
      text: (
        <>
          {status.incident[incident.state]} · {formatRelative(incident.updated_at, i18n.locale)} ·{" "}
          <Where inbox={page.inbox_id}>{page.name}</Where>
        </>
      ),
      to: `/status-pages/${page.id}/incidents/${incident.id}`,
      action: <Trans>Write an update</Trans>,
    })
  for (const e of data.failed) {
    const log = data.items.find((i) => i.kind === "updates" && i.page.id === e.changelog_id)
    if (!log || log.kind !== "updates") continue
    const title = entryTitle(e.translations, i18n.locale, log.page.default_locale)
    rows.push({
      key: `entry:${e.id}`,
      icon: <TriangleAlertIcon />,
      tone: "late",
      title: <Trans>“{title}” could not be published on time</Trans>,
      text: (
        <>
          {e.schedule_failed && failure[e.schedule_failed.reason]} ·{" "}
          <Where inbox={log.page.inbox_id}>{log.page.name}</Where>
        </>
      ),
      to: `/updates/${log.page.id}/entries/${e.id}`,
      action: <Trans>Look</Trans>,
    })
  }
  for (const i of data.items) {
    if (i.kind === "docs" && i.page.unanswered_threads + i.page.pending_posts > 0) {
      const open = i.page.unanswered_threads
      const pending = i.page.pending_posts
      rows.push({
        key: `docs:${i.page.origin}`,
        icon: <MessagesSquareIcon />,
        title: (
          <>
            <Plural value={open} one="# discussion waits for a reply" other="# discussions wait for a reply" />
            {pending > 0 && (
              <>
                {", "}
                <Plural value={pending} one="# post waits for approval" other="# posts wait for approval" />
              </>
            )}
          </>
        ),
        text: <Where inbox={i.page.inbox_id}>{host(i.page.origin)}</Where>,
        to: scoped("/docs", i.page.inbox_id),
        action: <Trans>Reply</Trans>,
      })
    }
    if (i.kind === "roadmap" && i.page.counts.pending > 0)
      rows.push({
        key: `roadmap:${i.page.id}`,
        icon: <LightbulbIcon />,
        title: (
          <Plural
            value={i.page.counts.pending}
            one="# suggestion waits for approval"
            other="# suggestions wait for approval"
          />
        ),
        text: <Where inbox={i.page.inbox_id}>{i.page.name}</Where>,
        to: scoped("/board", i.page.inbox_id),
        action: <Trans>Review</Trans>,
      })
  }
  for (const c of data.centers) {
    const report = data.reports.get(c.id)
    if (!report) continue
    const gaps = report.no_result_queries.filter((q) => q.query !== SCRUBBED)
    if (gaps.length > 0)
      rows.push({
        key: `gaps:${c.id}`,
        icon: <SearchXIcon />,
        title: (
          <Plural
            value={gaps.length}
            one="Readers searched # topic with no article"
            other="Readers searched # topics with no article"
          />
        ),
        text: (
          <span className="flex flex-wrap items-center gap-1.5">
            {gaps.slice(0, 4).map((q) => (
              <span key={`${q.locale}:${q.query}`} className="inline-flex items-center gap-1">
                <span className="rounded bg-muted px-1.5 font-medium text-foreground" dir="auto">
                  {q.query}
                </span>
                <span className="tabular-nums">{number.format(q.searches)}</span>
              </span>
            ))}
            <Where inbox={c.inbox_id}>{c.name}</Where>
          </span>
        ),
        to: `${scoped("/knowledge", c.inbox_id)}&tab=report`,
        action: <Trans>Write an article</Trans>,
      })
    const worst = report.top_articles
      .filter((a) => a.conversations >= 5)
      .toSorted((a, b) => b.conversations - a.conversations)[0]
    if (worst)
      rows.push({
        key: `article:${worst.article_id}`,
        icon: <MessageSquareTextIcon />,
        tone: "warn",
        title: <>“{worst.title}”</>,
        text: (
          <>
            <Plural
              value={worst.conversations}
              one="# conversation opened after reading it"
              other="# conversations opened after reading it"
            />{" "}
            · <Where inbox={c.inbox_id}>{c.name}</Where>
          </>
        ),
        to: articleLink(c.id, worst.article_id, c.default_locale),
        action: <Trans>Edit the article</Trans>,
      })
  }
  const drafts = data.items.filter(
    (i) => i.kind === "help" && i.page.counts.articles > i.page.counts.published_articles
  )
  if (drafts.length > 0) {
    const n = drafts.reduce(
      (s, i) => s + (i.kind === "help" ? i.page.counts.articles - i.page.counts.published_articles : 0),
      0
    )
    rows.push({
      key: "drafts",
      icon: <FilePenLineIcon />,
      title: <Plural value={n} one="# article is not published" other="# articles are not published" />,
      text: drafts.map(pageName).join(", "),
      to: `${scoped("/knowledge", drafts.length === 1 ? drafts[0].page.inbox_id : "")}${drafts.length === 1 ? "&" : "?"}state=draft`,
      action: <Trans>Review</Trans>,
    })
  }
  if (rows.length === 0) return null
  return (
    <Box
      title={<Trans>Waiting for you</Trans>}
      count={rows.length}
      side={<Trans>Last 30 days</Trans>}
      label={t`Waiting for you`}
    >
      <BoxRows>
        {rows.map((r) => (
          <BoxRow
            key={r.key}
            icon={r.icon}
            tone={r.tone}
            title={r.title}
            text={r.text}
            action={
              <LinkButton to={r.to} variant="outline" size="sm">
                {r.action}
              </LinkButton>
            }
          />
        ))}
      </BoxRows>
    </Box>
  )
}
