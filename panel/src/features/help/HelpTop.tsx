import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareTextIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { articleLink } from "@/features/help/centerQueries"
import { Box } from "@/features/public/Box"
import { Callout } from "@/features/public/Callout"
import { helpfulOf } from "@/features/public/SummaryReaders"
import { RangeChoice, Tiles, type Range } from "@/features/public/Tiles"
import type { HelpCenter, HelpReport } from "@/lib/api"

export function HelpTop({
  center,
  report,
  loading,
  days,
  onDays,
}: {
  center: HelpCenter
  report?: HelpReport
  loading: boolean
  days: Range
  onDays: (days: Range) => void
}) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = (n: number) =>
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(n)
  const worst = report?.top_articles
    .filter((a) => a.conversations >= 5)
    .toSorted((a, b) => b.conversations - a.conversations)[0]
  const helpful = worst && helpfulOf({ top_articles: [worst], most_down: [] })
  const votes = report ? helpfulOf(report) : { up: 0, down: 0 }
  const allVotes = votes.up + votes.down
  const conversations = report?.top_articles.reduce((n, a) => n + a.conversations, 0) ?? 0
  const sent = report?.top_articles.reduce((n, a) => n + a.sent, 0) ?? 0
  return (
    <>
      {worst && helpful && (
        <Callout
          icon={<MessageSquareTextIcon />}
          title={
            <Plural
              value={worst.conversations}
              one={<>“{worst.title}” led to # conversation</>}
              other={<>“{worst.title}” led to # conversations</>}
            />
          }
          actions={
            <LinkButton size="sm" to={articleLink(center.id, worst.article_id, center.default_locale)}>
              <Trans>Edit the article</Trans>
            </LinkButton>
          }
        >
          {helpful.up + helpful.down > 0 ? (
            <Trans>
              Only {percent(helpful.up / (helpful.up + helpful.down))} of readers found it helpful. Readers wrote to you
              right after reading it.
            </Trans>
          ) : (
            <Trans>Readers wrote to you right after reading it.</Trans>
          )}
        </Callout>
      )}
      {center.counts.articles > 0 && (
        <Box title={<Trans>What readers did</Trans>} side={<RangeChoice value={days} onChange={onDays} />}>
          <Tiles
            loading={loading}
            tiles={[
              { key: "views", value: number.format(report?.views ?? 0), label: <Trans>article reads</Trans> },
              {
                key: "helpful",
                value: allVotes ? percent(votes.up / allVotes) : "—",
                label: <Plural value={allVotes} one="found it helpful, # vote" other="found it helpful, # votes" />,
              },
              {
                key: "searches",
                value: number.format(report?.searches ?? 0),
                label: <Trans>searches, {number.format(report?.no_result_searches ?? 0)} without a result</Trans>,
              },
              {
                key: "conversations",
                value: number.format(conversations),
                tone: conversations > 0 ? "warn" : undefined,
                label: <Trans>reads that became a conversation</Trans>,
              },
              { key: "sent", value: number.format(sent), label: <Trans>times sent in a chat</Trans> },
            ]}
          />
        </Box>
      )}
    </>
  )
}
