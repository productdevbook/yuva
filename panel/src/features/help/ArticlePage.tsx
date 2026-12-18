import "@/features/help/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { ArticleDetails } from "@/features/help/ArticleDetails"
import { ArticleNotice } from "@/features/help/ArticleNotice"
import { useHelpCenters } from "@/features/help/centerQueries"
import {
  useArticleMutations,
  useHelpArticle,
  useRenderedMarkdown,
  useUploadHelpImage,
} from "@/features/help/articleQueries"
import { Compare } from "@/features/help/Compare"
import { Revisions } from "@/features/help/Revisions"
import { useGo } from "@/features/public/useGo"
import { languageFor } from "@/features/public/writing/language"
import { Opening } from "@/features/public/writing/Opening"
import { RenderedText } from "@/features/public/writing/ReadText"
import { TextState } from "@/features/public/writing/states"
import { useWriting } from "@/features/public/writing/useWriting"
import { WritingPage } from "@/features/public/writing/WritingPage"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import type { HelpArticle, HelpCenter } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatRelative, useLanguageName } from "@/lib/format"
import type { PageAction } from "@/lib/pageActions"
import { alt } from "@/lib/shortcuts"
import { useAltKey } from "@/hooks/use-alt-key"
import { memberName, useMemberMap } from "@/lib/workspace"
import { toast } from "@/lib/toast"

function Preview({ centerId, title, body }: { centerId: string; title: string; body: string }) {
  const { t } = useLingui()
  return (
    <RenderedText
      title={title}
      query={useRenderedMarkdown(centerId, useDebounced(body, 700))}
      label={t`Preview of the article`}
    />
  )
}

function Editor({
  center,
  article,
  locale,
  onLocale,
  onBack,
}: {
  center: HelpCenter
  article: HelpArticle
  locale: string
  onLocale: (l: string) => void
  onBack: () => void
}) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const m = useArticleMutations(center.id, article.id)
  const upload = useUploadHelpImage(center.id)
  const [confirm, dialog] = useConfirm()
  const [history, setHistory] = useState(false)
  const [comparing, setComparing] = useState(false)
  const members = useMemberMap()
  const text = article.translations.find((x) => x.locale === locale)
  const w = useWriting({
    text,
    write: ({ slug, ...fields }, base_version) =>
      m.save.mutateAsync({ locale, base_version, slug: slug || undefined, ...fields }),
  })
  const may = center.can_publish
  const published = !!text && text.state !== "draft"
  const state = !text ? "draft" : text.state === "published" && w.dirty ? "changed" : text.state
  useAltKey("KeyH", () => text && setHistory(true))
  const differs =
    !!text?.published && (text.published.title !== w.fields.title || text.published.body !== w.fields.body)
  useAltKey("KeyD", () => differs && setComparing(true))
  const editor = text?.updated_by_member_id ? members.get(text.updated_by_member_id) : undefined
  const author = !text
    ? undefined
    : text.updated_by_member_id
      ? editor
        ? memberName(editor)
        : t`A former teammate`
      : text.updated_by_api_key_id
        ? t`An API key`
        : undefined
  const switchTo = async (l: string) => {
    if (l === locale) return
    await w.save()
    if (!w.unsaved()) onLocale(l)
  }
  const publish = async () => {
    const res = await w.save()
    if (!res) return
    if (!may) {
      toast(t`Draft submitted. An owner or admin can publish it.`)
      return onBack()
    }
    m.publish.mutate({ locale, base_version: res.version }, { onSuccess: () => toast(t`Published`), onError: w.fail })
  }
  const unpublish = () =>
    confirm({
      title: <Trans>Unpublish this translation?</Trans>,
      description: <Trans>The page stops working for visitors. The draft stays, and you can publish it again.</Trans>,
      confirm: <Trans>Unpublish</Trans>,
      run: () => m.unpublish.mutate(locale, { onSuccess: () => toast(t`Unpublished`) }),
    })
  const removeText = () => {
    const name = language(locale)
    confirm({
      title: <Trans>Delete the {name} translation?</Trans>,
      description: <Trans>Its draft and revisions are deleted. The other languages stay.</Trans>,
      confirm: <Trans>Delete translation</Trans>,
      run: () => {
        m.removeTranslation.mutate(locale, {
          onSuccess: () => {
            w.drop()
            toast(t`Translation deleted`)
            onLocale(article.translations.find((x) => x.locale !== locale)?.locale ?? center.default_locale)
          },
        })
      },
    })
  }
  const remove = () =>
    confirm({
      title: <Trans>Delete this article?</Trans>,
      description: <Trans>Every translation, its revisions and its counters are deleted.</Trans>,
      confirm: <Trans>Delete article</Trans>,
      run: () => {
        m.remove.mutate(undefined, {
          onSuccess: () => {
            w.drop()
            toast(t`Article deleted`)
            onBack()
          },
        })
      },
    })
  const url = text?.url
  const look: PageAction[] = [
    ...(url
      ? [
          {
            id: "article-view",
            label: t`View the public page`,
            keys: "w",
            run: () => void window.open(url, "_blank", "noopener,noreferrer"),
          },
        ]
      : []),
    ...(differs
      ? [{ id: "article-compare", label: t`Compare with published`, keys: `${alt} d`, run: () => setComparing(true) }]
      : []),
    ...(text ? [{ id: "article-history", label: t`Revisions`, keys: `${alt} h`, run: () => setHistory(true) }] : []),
  ]
  const danger: PageAction[] = [
    ...(may && published ? [{ id: "article-unpublish", label: t`Unpublish`, keys: "u", run: unpublish }] : []),
    ...(text && article.translations.length > 1 && (may || !published)
      ? [{ id: "article-delete-text", label: t`Delete this translation`, run: removeText, destructive: true }]
      : []),
    ...(may || article.translations.every((x) => x.state === "draft")
      ? [{ id: "article-delete", label: t`Delete article`, keys: "Delete", run: remove, destructive: true }]
      : []),
  ]
  return (
    <WritingPage
      name={t`Article`}
      placeholder={t`Article title`}
      back={{ label: t`Help center`, to: "/knowledge", go: onBack }}
      open={url ? { label: t`View on page`, url } : undefined}
      notices={<ArticleNotice center={center} article={article} />}
      w={w}
      badge={<TextState state={state} />}
      locale={locale}
      page={center}
      texts={article.translations}
      onLocale={onLocale}
      primary={{
        label: !may ? t`Submit draft` : state === "changed" ? t`Publish changes` : t`Publish`,
        run: () => void publish(),
        busy: m.publish.isPending,
        done: may && state === "published",
      }}
      groups={[look, danger]}
      error={m.publish.error ?? m.unpublish.error ?? m.update.error ?? m.remove.error ?? m.removeTranslation.error}
      upload={upload}
      preview={<Preview centerId={center.id} title={w.fields.title} body={w.fields.body} />}
      details={
        <ArticleDetails
          center={center}
          article={article}
          w={w}
          update={m.update}
          locale={locale}
          onLocale={(l) => void switchTo(l)}
          onHistory={() => setHistory(true)}
          publish={
            <Side title={<Trans>Publish</Trans>}>
              <span>
                <TextState state={state} />
              </span>
              {text && author && (
                <p className="text-muted-foreground">
                  {state === "published" ? (
                    <Trans>
                      Last saved {formatRelative(text.updated_at, i18n.locale)} by {author}.
                    </Trans>
                  ) : (
                    <Trans>
                      Draft by {author}, saved {formatRelative(text.updated_at, i18n.locale)}.
                    </Trans>
                  )}
                </p>
              )}
              {differs && (
                <Button variant="outline" size="sm" className="self-start" onClick={() => setComparing(true)}>
                  <Trans>Compare with published</Trans>
                </Button>
              )}
              {text?.published && (
                <p className="text-muted-foreground">
                  <Trans>Published {formatRelative(text.published.published_at, i18n.locale)}.</Trans>{" "}
                  {state === "changed" && <Trans>Readers see the published copy until you publish the changes.</Trans>}
                </p>
              )}
              {may && published && (
                <Button variant="ghost" size="sm" className="-ms-2 self-start text-late" onClick={unpublish}>
                  <Trans>Unpublish</Trans>
                </Button>
              )}
            </Side>
          }
        />
      }
    >
      {comparing && text?.published && (
        <Compare
          published={text.published}
          draft={{ title: w.fields.title, body: w.fields.body }}
          onClose={() => setComparing(false)}
        />
      )}
      {history && text && (
        <Revisions
          centerId={center.id}
          articleId={article.id}
          locale={locale}
          restoring={m.restore.isPending}
          error={m.restore.error}
          onClose={() => setHistory(false)}
          onRestore={async (r) => {
            const saved = await w.save()
            m.restore.mutate(
              { locale, revisionId: r.id, base_version: saved?.version ?? text.version },
              {
                onSuccess: (restored) => {
                  w.adopt(restored)
                  setHistory(false)
                  toast(t`Version restored to the draft`)
                },
              }
            )
          }}
        />
      )}
      {dialog}
    </WritingPage>
  )
}

export function ArticlePage() {
  const { t } = useLingui()
  const { centerId, articleId } = useRoute("knowledge-centerId-articles-articleId").params
  const { params, set } = useAddress()
  const { go } = useGo()
  const centers = useHelpCenters()
  const article = useHelpArticle(centerId, articleId)
  const center = centers.data?.find((c) => c.id === centerId)
  const back = () => go("/knowledge")
  if (!center || !article.data)
    return (
      <Opening
        title={t`Help center`}
        onBack={back}
        error={
          article.error ?? centers.error ?? (centers.data && !center ? t`This help center no longer exists.` : null)
        }
        onRetry={() => void article.refetch()}
      />
    )
  const locale = languageFor(params.get("locale"), center, article.data.translations)
  return (
    <Editor
      key={`${articleId}:${locale}`}
      center={center}
      article={article.data}
      locale={locale}
      onLocale={(l) => set({ locale: l })}
      onBack={back}
    />
  )
}
