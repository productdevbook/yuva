import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { useArticleMutations } from "@/features/help/articleQueries"
import { useHelpCollections } from "@/features/help/centerQueries"
import { collectionName } from "@/features/help/text"
import { SlugField } from "@/features/public/writing/SlugField"
import type { Writing } from "@/features/public/writing/useWriting"
import type { HelpArticle, HelpArticleTranslation, HelpCenter } from "@/lib/api"

const NONE = "none"

export function ArticleDetails({
  center,
  article,
  w,
  update,
}: {
  center: HelpCenter
  article: HelpArticle
  w: Writing<HelpArticleTranslation>
  update: ReturnType<typeof useArticleMutations>["update"]
}) {
  const { t, i18n } = useLingui()
  const collections = useHelpCollections(center.id).data ?? []
  const [paths, setPaths] = useState(article.paths.join("\n"))
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="article-collection">
          <Trans>Collection</Trans>
        </FieldLabel>
        <PickSelect
          id="article-collection"
          value={article.collection_id ?? NONE}
          options={[
            [NONE, t`No collection`],
            ...collections.map((c): [string, string] => [c.id, collectionName(c, i18n.locale, center.default_locale)]),
          ]}
          onChange={(v) => update.mutate({ collection_id: v === NONE ? null : v })}
        />
      </Field>
      <SlugField w={w} />
      <Field>
        <FieldLabel htmlFor="article-keywords">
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
      <Field>
        <FieldLabel htmlFor="article-paths">
          <Trans>Suggest on pages</Trans>
        </FieldLabel>
        <Textarea
          id="article-paths"
          value={paths}
          dir="ltr"
          spellCheck={false}
          placeholder="/billing/*"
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
    </FieldGroup>
  )
}
