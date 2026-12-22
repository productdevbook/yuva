import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useHelpArticle, useRenderedMarkdown } from "@/features/help/articleQueries"
import { useHelpCenter, type HelpOption } from "@/features/help/queries"
import { RenderedText } from "@/features/public/writing/ReadText"

export function InternalArticle({
  inboxId,
  option,
  onInsert,
  onClose,
}: {
  inboxId: string
  option: HelpOption
  onInsert: (text: string) => void
  onClose: () => void
}) {
  const { t } = useLingui()
  const centerId = useHelpCenter(inboxId)?.id ?? ""
  const article = useHelpArticle(centerId, option.id)
  const published = article.data?.translations.find((x) => x.locale === option.locale)?.published
  const html = useRenderedMarkdown(published ? centerId : "", published?.body ?? "")
  const gone = article.data && !published
  return (
    <PanelDialog
      title={t`Internal article`}
      description={t`Only your team can read it. Insert text copies its words into the reply, where you can edit them.`}
      onClose={onClose}
      finalFocus={() => false}
      className="sm:max-w-3xl"
    >
      <ErrorAlert error={article.error ?? (gone ? t`This article is no longer published.` : null)} />
      {published ? (
        <div className="max-h-[60vh] overflow-y-auto">
          <RenderedText title={published.title} query={html} label={published.title} />
        </div>
      ) : (
        article.isPending && <Skeleton className="h-64 w-full" />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
        <Button autoFocus disabled={!published} onClick={() => published && onInsert(published.body)}>
          <Trans>Insert text</Trans>
        </Button>
      </div>
    </PanelDialog>
  )
}
