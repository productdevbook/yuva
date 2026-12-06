import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { useCreateArticle } from "@/features/help/articleQueries"
import { collectionName } from "@/features/help/text"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import { useGo } from "@/features/public/useGo"
import type { HelpCenter, HelpCollection } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const NONE = "none"

export function NewArticle({
  center,
  collections,
  collectionId,
  title: initial,
  onClose,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  collectionId: string
  title: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const { go } = useGo()
  const language = useLanguageName()
  const errorText = usePublicError()
  const create = useCreateArticle(center.id)
  const [title, setTitle] = useState(initial)
  const [locale, setLocale] = useState(center.default_locale)
  const [collection, setCollection] = useState(collectionId || NONE)
  return (
    <LinkForm
      title={<Trans>New article</Trans>}
      description={<Trans>Start with a title. You write the text next.</Trans>}
      submit={<Trans>Create article</Trans>}
      ready={title.trim().length >= 3}
      busy={create.isPending}
      error={errorText(create.error)}
      onClose={onClose}
      onSubmit={() =>
        create.mutate(
          { locale, title: title.trim(), collection_id: collection === NONE ? undefined : collection },
          { onSuccess: (a) => go(`/knowledge/${center.id}/articles/${a.id}`, { locale }) }
        )
      }
    >
      <LinkField id="article-title" label={<Trans>Title</Trans>}>
        <Input
          id="article-title"
          value={title}
          maxLength={200}
          autoFocus
          placeholder={t`How do I reset my password?`}
          onChange={(e) => setTitle(e.target.value)}
        />
      </LinkField>
      {center.locales.length > 1 && (
        <LinkField id="article-locale" label={<Trans>Language</Trans>}>
          <PickSelect
            id="article-locale"
            value={locale}
            options={center.locales.map((l) => [l, language(l)])}
            onChange={setLocale}
          />
        </LinkField>
      )}
      {collections.length > 0 && (
        <LinkField id="article-collection" label={<Trans>Collection</Trans>}>
          <PickSelect
            id="article-collection"
            value={collection}
            options={[
              [NONE, t`No collection`],
              ...collections.map((c): [string, string] => [c.id, collectionName(c, center.default_locale)]),
            ]}
            onChange={setCollection}
          />
        </LinkField>
      )}
    </LinkForm>
  )
}
