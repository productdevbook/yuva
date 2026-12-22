import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Facts } from "@/components/Facts"
import { PickSelect } from "@/components/PickSelect"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ArticleAi } from "@/features/help/ArticleAi"
import { ArticleReaders } from "@/features/help/ArticleReaders"
import type { useArticleMutations } from "@/features/help/articleQueries"
import { useHelpRevisions } from "@/features/help/articleQueries"
import { useHelpCollections, useHelpReport } from "@/features/help/centerQueries"
import { CommentsLink } from "@/features/help/CommentsLink"
import { collectionName } from "@/features/help/text"
import { host } from "@/features/public/kinds"
import { Languages } from "@/features/public/writing/Languages"
import { SlugField } from "@/features/public/writing/SlugField"
import type { Writing } from "@/features/public/writing/useWriting"
import type { HelpArticle, HelpArticleTranslation, HelpCenter } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

const NONE = "none"
const SHOWN = 4

function Numbers({ center, article }: { center: HelpCenter; article: HelpArticle }) {
  const { t, i18n } = useLingui()
  const report = useHelpReport(center.id, 30).data
  if (!report) return null
  const s = [...report.top_articles, ...report.most_down].find((a) => a.article_id === article.id)
  const complete = report.top_articles.length < 20
  if (!s && !complete) return null
  const number = new Intl.NumberFormat(i18n.locale)
  const votes = (s?.helpful_up ?? 0) + (s?.helpful_down ?? 0)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  return (
    <Side
      title={
        <span className="flex justify-between">
          <Trans>This article</Trans>
          <span className="font-normal">
            <Trans>Last 30 days</Trans>
          </span>
        </span>
      }
    >
      <Facts
        end
        rows={[
          [t`Reads`, number.format(s?.views ?? 0)],
          [
            t`Found it helpful`,
            votes
              ? `${percent.format((s?.helpful_up ?? 0) / votes)} · ${t`${s?.helpful_up ?? 0} yes, ${s?.helpful_down ?? 0} no`}`
              : "—",
          ],
          [t`Comments`, <CommentsLink key="comments" articleId={article.id} count={s?.comments ?? 0} />],
          [t`Conversations started`, number.format(s?.conversations ?? 0)],
          [t`Sent in a chat`, number.format(s?.sent ?? 0)],
        ]}
      />
    </Side>
  )
}

function History({
  center,
  article,
  locale,
  onAll,
}: {
  center: HelpCenter
  article: HelpArticle
  locale: string
  onAll: () => void
}) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const list = useHelpRevisions(center.id, article.id, locale, true).data ?? []
  if (list.length === 0) return null
  const kinds = { save: t`Saved`, publish: t`Published`, restore: t`Restored` }
  return (
    <Side
      title={
        <span className="flex items-center justify-between">
          <Trans>Revisions</Trans>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={onAll}>
            <Trans>All</Trans>
          </Button>
        </span>
      }
    >
      <ul className="flex flex-col gap-2">
        {list.slice(0, SHOWN).map((r) => {
          const m = r.author_member_id ? members.get(r.author_member_id) : undefined
          return (
            <li key={r.id} className="flex items-center gap-2">
              <span className="rounded border px-1.5 text-xs">{kinds[r.kind]}</span>
              <span className="min-w-0 flex-1 truncate">{m ? memberName(m) : r.via || t`An API key`}</span>
              <span className="text-xs text-muted-foreground">{formatRelative(r.created_at, i18n.locale)}</span>
            </li>
          )
        })}
      </ul>
    </Side>
  )
}

export function ArticleDetails({
  center,
  article,
  w,
  update,
  publish,
  locale,
  onLocale,
  onHistory,
}: {
  center: HelpCenter
  article: HelpArticle
  w: Writing<HelpArticleTranslation>
  update: ReturnType<typeof useArticleMutations>["update"]
  publish: React.ReactNode
  locale: string
  onLocale: (locale: string) => void
  onHistory: () => void
}) {
  const { t, i18n } = useLingui()
  const collections = useHelpCollections(center.id).data ?? []
  const [paths, setPaths] = useState(article.paths.join("\n"))
  const url = w.text?.url
  return (
    <>
      {publish}
      <ArticleReaders center={center} article={article} update={update} />
      <ArticleAi center={center} article={article} update={update} />
      <Side title={<Trans>Address</Trans>}>
        <SlugField w={w} />
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="text-xs wrap-anywhere text-muted-foreground hover:underline"
          >
            {host(url)}
          </a>
        )}
      </Side>
      <Side title={<Trans>Collection</Trans>}>
        <PickSelect
          label={t`Collection`}
          value={article.collection_id ?? NONE}
          options={[
            [NONE, t`No collection`],
            ...collections.map((c): [string, string] => [c.id, collectionName(c, i18n.locale, center.default_locale)]),
          ]}
          onChange={(v) => update.mutate({ collection_id: v === NONE ? null : v })}
        />
      </Side>
      {center.locales.length > 1 && (
        <Languages page={center} texts={article.translations} locale={locale} onLocale={onLocale} />
      )}
      <Side title={<Trans>Search words</Trans>}>
        <Field>
          <FieldLabel htmlFor="article-keywords" className="sr-only">
            <Trans>Search words</Trans>
          </FieldLabel>
          <Input
            id="article-keywords"
            value={w.fields.keywords}
            maxLength={500}
            dir="auto"
            onChange={(e) => w.set({ keywords: e.target.value })}
          />
          <FieldDescription>
            <Trans>Other words visitors might type, such as synonyms.</Trans>
          </FieldDescription>
        </Field>
      </Side>
      <Side title={<Trans>Suggest on pages</Trans>}>
        <Field>
          <FieldLabel htmlFor="article-paths" className="sr-only">
            <Trans>Suggest on pages</Trans>
          </FieldLabel>
          <Textarea
            id="article-paths"
            value={paths}
            dir="ltr"
            spellCheck={false}
            placeholder="/billing/*"
            className="font-mono text-xs"
            onChange={(e) => setPaths(e.target.value)}
            onBlur={() => {
              const next = paths
                .split("\n")
                .map((p) => p.trim())
                .filter(Boolean)
              if (next.join("\n") !== article.paths.join("\n")) update.mutate({ paths: next })
            }}
          />
          <FieldDescription>
            <Trans>One path per line. The chat widget suggests this article there.</Trans>
          </FieldDescription>
        </Field>
      </Side>
      <Numbers center={center} article={article} />
      {w.text && <History center={center} article={article} locale={locale} onAll={onHistory} />}
    </>
  )
}
