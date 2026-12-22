import { Trans } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useHelpArticle } from "@/features/help/articleQueries"
import { articleLink } from "@/features/help/centerQueries"
import { useHelpCenter } from "@/features/help/queries"

function Article({ id, inboxId }: { id: string; inboxId: string }) {
  const center = useHelpCenter(inboxId)
  const { data: article, isError } = useHelpArticle(center?.id ?? "", id)
  if (!center || !article || isError) return null
  const published = article.translations.filter((x) => x.published)
  const texts = published.length ? published : article.translations
  const text = texts.find((x) => x.locale === center.default_locale) ?? texts[0]
  if (!text) return null
  return (
    <Section title={<Trans>Read before writing</Trans>}>
      <Link
        dir="auto"
        to={articleLink(center.id, article.id, text.locale)}
        className="self-start underline underline-offset-4 wrap-anywhere hover:text-foreground"
      >
        {text.published?.title ?? text.title}
      </Link>
    </Section>
  )
}

export function ReadArticle() {
  const { c } = useCurrent()
  return c.help_article_id ? <Article id={c.help_article_id} inboxId={c.inbox_id} /> : null
}
