import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareTextIcon, SearchXIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { articleLink } from "@/features/help/centerQueries"
import { Box, BoxRow, BoxRows, Count } from "@/features/public/Box"
import { Callout } from "@/features/public/Callout"
import { helpfulOf } from "@/features/public/SummaryReaders"
import { RangeChoice, Tiles, type Range } from "@/features/public/Tiles"
import type { HelpCenter, HelpReport } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const SCRUBBED = "(scrubbed)"
const GAPS = 4

export function HelpTop({
  center,
  report,
  loading,
  days,
  onDays,
  onWrite,
  onReport,
}: {
  center: HelpCenter
  report?: HelpReport
  loading: boolean
  days: Range
  onDays: (days: Range) => void
  onWrite: (title: string) => void
  onReport: () => void
}) {
  const { i18n } = useLingui()
  const language = useLanguageName()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = (n: number) =>
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(n)
  const worst = report?.top_articles
    .filter((a) => a.conversations >= 5)
    .toSorted((a, b) => b.conversations - a.conversations)[0]
  const votes = report ? helpfulOf(report) : { up: 0, down: 0 }
  const allVotes = votes.up + votes.down
  const conversations = report?.top_articles.reduce((n, a) => n + a.conversations, 0) ?? 0
  const sent = report?.top_articles.reduce((n, a) => n + a.sent, 0) ?? 0
  const gaps = (report?.no_result_queries ?? []).filter((q) => q.query !== SCRUBBED)
  const scrubbed = report?.no_result_queries.find((q) => q.query === SCRUBBED)
  const helpful = worst && helpfulOf({ top_articles: [worst], most_down: [] })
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
      {report && (gaps.length > 0 || scrubbed) && (
        <Box
          icon={<SearchXIcon />}
          title={<Trans>What readers could not find</Trans>}
          count={gaps.length}
          side={<Trans>Last {report.days} days</Trans>}
          foot={
            <>
              <span className="me-auto">
                <Trans>Adding the words readers use to an article’s search words helps too.</Trans>
              </span>
              <Button variant="link" size="sm" className="h-auto p-0 text-foreground" onClick={onReport}>
                <Trans>Full report</Trans>
              </Button>
            </>
          }
        >
          <BoxRows>
            {gaps.slice(0, GAPS).map((q) => (
              <BoxRow
                key={`${q.locale}:${q.query}`}
                title={
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span dir="auto">{q.query}</span>
                    <span className="text-sm font-normal text-muted-foreground">
                      {language(q.locale)} · <Plural value={q.searches} one="# search" other="# searches" />
                    </span>
                  </span>
                }
                text={<Trans>No article or draft matches.</Trans>}
                action={
                  <Button variant="outline" size="sm" onClick={() => onWrite(q.query)}>
                    <Trans>Write an article</Trans>
                  </Button>
                }
              />
            ))}
            {scrubbed && (
              <BoxRow
                title={
                  <span className="flex items-baseline gap-2 font-normal text-muted-foreground">
                    <Trans>An address, a link or a number</Trans>
                    <Count n={number.format(scrubbed.searches)} />
                  </span>
                }
                text={<Trans>Hidden because it looked like personal data.</Trans>}
              />
            )}
          </BoxRows>
        </Box>
      )}
    </>
  )
}
