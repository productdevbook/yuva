import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareTextIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { articleLink } from "@/features/help/centerQueries"
import { Callout } from "@/features/public/Callout"
import { helpfulOf } from "@/features/public/SummaryReaders"
import type { HelpCenter, HelpReport } from "@/lib/api"

export function HelpTop({ center, report }: { center: HelpCenter; report?: HelpReport }) {
  const { i18n } = useLingui()
  const percent = (n: number) =>
    new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(n)
  const worst = report?.top_articles
    .filter((a) => a.conversations >= 5)
    .toSorted((a, b) => b.conversations - a.conversations)[0]
  const helpful = worst && helpfulOf({ top_articles: [worst], most_down: [] })
  if (!worst || !helpful) return null
  return (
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
  )
}
