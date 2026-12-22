import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"
import { CopyIcon } from "lucide-react"

import { Facts, type FactRow } from "@/components/Facts"
import { IconButton } from "@/components/IconButton"
import { Badge } from "@/components/ui/badge"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Files } from "@/features/conversation/messages/Files"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { Highlight, Time } from "@/features/conversation/messages/parts"
import { Said } from "@/features/conversation/messages/Said"
import { articleLink } from "@/features/help/centerQueries"
import { useHelpCenter } from "@/features/help/queries"
import type { Feedback, Message } from "@/lib/api"
import { useFeedbackCategories } from "@/lib/categories"
import { useLanguageName } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

type Article = NonNullable<Feedback["article"]>

function ArticleValue({ article, inboxId }: { article: Article; inboxId: string }) {
  const center = useHelpCenter(inboxId)
  const language = useLanguageName()
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {center ? (
        <Link
          dir="auto"
          to={articleLink(center.id, article.id, article.locale)}
          className="underline underline-offset-4 hover:text-foreground"
        >
          {article.title}
        </Link>
      ) : (
        <span dir="auto">{article.title}</span>
      )}
      <Badge variant="outline">{language(article.locale)}</Badge>
    </span>
  )
}

function useFeedbackRows(f: Feedback): [string, string][] {
  const { t } = useLingui()
  const rows: [string, string | undefined][] = [
    [t`App`, [f.app_version, f.build && `(${f.build})`].filter(Boolean).join(" ")],
    [t`System`, [f.os, f.os_version].filter(Boolean).join(" ")],
    [t`Device`, f.device_model],
    [t`Locale`, f.locale],
    [t`Screen`, f.screen],
    [t`Installation`, f.installation_id],
  ]
  if (f.page_url)
    rows.push(
      [t`Page`, f.page_title],
      [t`Address`, f.page_url],
      [t`Rating`, f.rating && (f.rating === "up" ? t`Helpful` : t`Not helpful`)],
      [t`Replies`, f.allow_email ? t`By e-mail` : t`No e-mail address given`]
    )
  else rows.push([t`Replies`, f.allow_email ? t`In the app and by e-mail` : t`Only in the app`])
  return rows.filter((r): r is [string, string] => !!r[1])
}

export function FeedbackMessage({
  m,
  ctx,
  name,
  feedback,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  feedback: Feedback
}) {
  const { t } = useLingui()
  const category = useFeedbackCategories().find(feedback.category, ctx.inboxId)
  const rows = useFeedbackRows(feedback)
  const language = useLanguageName()
  const { score, article } = feedback
  const copied: [string, string][] = [[t`Category`, category.name]]
  const shown: FactRow[] = []
  if (article) {
    copied.push([t`Article`, `${article.title} (${language(article.locale)})`])
    shown.push([t`Article`, <ArticleValue key="article" article={article} inboxId={ctx.inboxId ?? ""} />])
  }
  const copy = () =>
    void navigator.clipboard.writeText([...copied, ...rows].map(([k, v]) => `${k}: ${v}`).join("\n")).then(
      () => toast(t`Copied`),
      () => toast(t`Could not copy`)
    )
  usePageActions({
    title: t`Feedback`,
    actions: [{ id: "copy", label: t`Copy the feedback details`, keys: SHORTCUTS.copyDetails, run: copy }],
  })
  return (
    <Said
      id={m.id}
      team={false}
      who={name}
      label={
        <span className="flex gap-1">
          <Badge variant="outline">{category.name}</Badge>
          {score && <Badge variant="outline" title={t`Score ${score} out of 5`}>{`${score}/5`}</Badge>}
        </span>
      }
      time={<Time iso={m.created_at} />}
      menu={<MessageMenu m={m} ctx={ctx} />}
      found={ctx.find?.current === m.id}
      text={m.body && <Highlight text={m.body} query={ctx.find?.query} />}
    >
      <Files items={m.attachments} />
      <div className="flex items-start gap-2 px-3 pt-2">
        <Facts rows={[...shown, ...rows]} />
        <IconButton size="icon-xs" label={t`Copy the feedback details`} onClick={copy}>
          <CopyIcon />
        </IconButton>
      </div>
    </Said>
  )
}
