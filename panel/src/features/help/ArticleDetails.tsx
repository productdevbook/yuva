import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { Side } from "@/components/Side"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ArticleAi } from "@/features/help/ArticleAi"
import { ArticleReaders } from "@/features/help/ArticleReaders"
import type { useArticleMutations } from "@/features/help/articleQueries"
import { useHelpRevisions } from "@/features/help/articleQueries"
import { useHelpCollections } from "@/features/help/centerQueries"
import { collectionName } from "@/features/help/text"
import { Languages } from "@/features/public/writing/Languages"
import { SlugField } from "@/features/public/writing/SlugField"
import type { Writing } from "@/features/public/writing/useWriting"
import type { HelpArticle, HelpArticleTranslation, HelpCenter } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

const NONE = "none"
const SHOWN = 4

type Update = ReturnType<typeof useArticleMutations>["update"]

function History({ center, article, locale }: { center: HelpCenter; article: HelpArticle; locale: string }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const list = useHelpRevisions(center.id, article.id, locale, true).data ?? []
  if (list.length === 0) return null
  return (
    <div className="y-sec">
      <h3>
        <Trans>History</Trans>
      </h3>
      <ul className="y-hist mt-2">
        {list.slice(0, SHOWN).map((r) => {
          const m = r.author_member_id ? members.get(r.author_member_id) : undefined
          const who = m ? memberName(m) : r.via || t`An API key`
          return (
            <li key={r.id}>
              <span>{formatRelative(r.created_at, i18n.locale)}</span>
              <span>
                {r.kind === "publish" ? (
                  <Trans>{who} published</Trans>
                ) : r.kind === "restore" ? (
                  <Trans>{who} restored an earlier version</Trans>
                ) : (
                  <Trans>{who} saved</Trans>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function ArticleDetails({
  center,
  article,
  w,
  locale,
  onLocale,
}: {
  center: HelpCenter
  article: HelpArticle
  w: Writing<HelpArticleTranslation>
  locale: string
  onLocale: (locale: string) => void
}) {
  const { i18n } = useLingui()
  const collections = useHelpCollections(center.id).data ?? []
  const collection = collections.find((c) => c.id === article.collection_id)
  const slug = w.fields.slug || w.text?.slug
  return (
    <>
      <div className="y-sec">
        <h3>
          <Trans>Where</Trans>
        </h3>
        <dl className="y-fa">
          <dt>
            <Trans>Help center</Trans>
          </dt>
          <dd dir="auto">{center.name}</dd>
          <dt>
            <Trans>Collection</Trans>
          </dt>
          <dd dir="auto">
            {collection ? collectionName(collection, i18n.locale, center.default_locale) : <Trans>No collection</Trans>}
          </dd>
          {slug && (
            <>
              <dt>
                <Trans>Address</Trans>
              </dt>
              <dd className="y-mono" dir="ltr">
                {w.text?.url ? (
                  <a href={w.text.url} target="_blank" rel="noreferrer" className="hover:underline">
                    /{slug}
                  </a>
                ) : (
                  `/${slug}`
                )}
              </dd>
            </>
          )}
        </dl>
      </div>
      <Languages page={center} texts={article.translations} locale={locale} onLocale={onLocale} />
      {w.text && <History center={center} article={article} locale={locale} />}
    </>
  )
}

export function ArticleSettings({
  center,
  article,
  w,
  update,
  onClose,
}: {
  center: HelpCenter
  article: HelpArticle
  w: Writing<HelpArticleTranslation>
  update: Update
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const collections = useHelpCollections(center.id).data ?? []
  const [paths, setPaths] = useState(article.paths.join("\n"))
  return (
    <PanelDialog title={<Trans>Article settings</Trans>} onClose={onClose} className="sm:max-w-[560px]">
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
      <Side title={<Trans>Address</Trans>}>
        <SlugField w={w} />
      </Side>
      <ArticleReaders center={center} article={article} update={update} />
      <ArticleAi center={center} article={article} update={update} />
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
    </PanelDialog>
  )
}
