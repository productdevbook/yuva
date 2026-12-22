import { Trans, useLingui } from "@lingui/react/macro"

import { RadioCards } from "@/components/RadioCards"
import { Side } from "@/components/Side"
import type { useArticleMutations } from "@/features/help/articleQueries"
import type { HelpArticle, HelpCenter } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

export function ArticleReaders({
  center,
  article,
  update,
}: {
  center: HelpCenter
  article: HelpArticle
  update: ReturnType<typeof useArticleMutations>["update"]
}) {
  const { t } = useLingui()
  const [confirm, dialog] = useConfirm()
  const published = article.translations.some((x) => x.state !== "draft")
  const locked = published && !center.can_publish
  const change = (visibility: HelpArticle["visibility"]) => {
    if (visibility === article.visibility) return
    const run = () => update.mutate({ visibility })
    if (!published) return run()
    confirm(
      visibility === "internal"
        ? {
            title: <Trans>Only for your team?</Trans>,
            description: <Trans>Customers will no longer see this article.</Trans>,
            confirm: <Trans>Team only</Trans>,
            run,
          }
        : {
            title: <Trans>Open to everyone?</Trans>,
            description: <Trans>This article will become public.</Trans>,
            confirm: <Trans>Make public</Trans>,
            run,
          }
    )
  }
  return (
    <Side title={<Trans>Who can read this</Trans>}>
      <RadioCards
        id="article-readers"
        label={t`Who can read this`}
        value={article.visibility}
        disabled={locked || update.isPending}
        options={[
          {
            value: "public",
            title: <Trans>Everyone</Trans>,
            hint: (
              <Trans>Customers find it on the public page, in the widget and in your app once it is published.</Trans>
            ),
          },
          {
            value: "internal",
            title: <Trans>Team only</Trans>,
            hint: <Trans>Only teammates who see this inbox read it. It cannot be sent to a customer.</Trans>,
          },
        ]}
        onChange={change}
      />
      {locked && (
        <p className="text-muted-foreground">
          <Trans>This article is published, so only members who may publish can change this.</Trans>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        <Trans>Image addresses cannot be guessed, but they are not private: whoever has one can open the image.</Trans>
      </p>
      {dialog}
    </Side>
  )
}
