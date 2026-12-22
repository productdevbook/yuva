import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { useInboxLink } from "@/features/inbox/address"

export function CommentsLink({ articleId, count }: { articleId: string; count: number }) {
  const { t, i18n } = useLingui()
  const inboxLink = useInboxLink()
  const shown = new Intl.NumberFormat(i18n.locale).format(count)
  if (count === 0) return shown
  return (
    <Link
      to={inboxLink({ view: "all", kind: "feedback", help_article_id: articleId })}
      className="underline underline-offset-4 hover:text-foreground"
      aria-label={t`Comments: ${shown}. Open them in the inbox`}
    >
      {shown}
    </Link>
  )
}
