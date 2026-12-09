import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareTextIcon } from "lucide-react"

import { useHelpReport } from "@/features/help/centerQueries"
import { Callout } from "@/features/public/Callout"
import type { HelpArticle, HelpCenter } from "@/lib/api"

const MANY = 5

export function ArticleNotice({ center, article }: { center: HelpCenter; article: HelpArticle }) {
  const { i18n } = useLingui()
  const report = useHelpReport(center.id, 30).data
  const s = report && [...report.top_articles, ...report.most_down].find((a) => a.article_id === article.id)
  if (!s || s.conversations < MANY) return null
  const votes = s.helpful_up + s.helpful_down
  const share = votes
    ? new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(s.helpful_up / votes)
    : undefined
  return (
    <Callout
      tone="plain"
      icon={<MessageSquareTextIcon />}
      title={
        <Plural
          value={s.conversations}
          one="Readers opened # conversation after this article"
          other="Readers opened # conversations after this article"
        />
      }
    >
      {share ? (
        <Trans>In the last 30 days {share} of the readers who voted found it helpful.</Trans>
      ) : (
        <Trans>Counted over the last 30 days.</Trans>
      )}
    </Callout>
  )
}
