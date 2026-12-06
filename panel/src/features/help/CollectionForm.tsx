import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCollectionMutations } from "@/features/help/centerQueries"
import { ICON_COMPONENTS } from "@/features/help/icons"
import { siblings } from "@/features/help/order"
import { collectionName, useIconText } from "@/features/help/text"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import type { HelpCenter, HelpCollection, HelpCollectionTranslationInput, HelpIcon } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

const NONE = "none"

export function CollectionForm({
  center,
  all,
  edit,
  parentId,
  onClose,
}: {
  center: HelpCenter
  all: HelpCollection[]
  edit?: HelpCollection
  parentId?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const errorText = usePublicError()
  const icons = useIconText()
  const m = useCollectionMutations(center.id)
  const main = center.default_locale
  const [locale, setLocale] = useState(main)
  const [text, setText] = useState<Record<string, { name: string; description: string }>>(() =>
    Object.fromEntries(
      center.locales.map((l) => [
        l,
        { name: edit?.translations[l]?.name ?? "", description: edit?.translations[l]?.description ?? "" },
      ])
    )
  )
  const [icon, setIcon] = useState<string>(edit?.icon ?? "")
  const [parent, setParent] = useState((edit ? edit.parent_id : parentId) ?? NONE)
  const parents = all.filter((c) => !c.parent_id && c.id !== edit?.id)
  const nests = !(edit && all.some((c) => c.parent_id === edit.id)) && parents.length > 0
  const filled = center.locales.filter((l) => text[l].name.trim())
  const set = (v: Partial<{ name: string; description: string }>) =>
    setText((old) => ({ ...old, [locale]: { ...old[locale], ...v } }))
  const submit = () => {
    const translations: Record<string, HelpCollectionTranslationInput> = {}
    for (const l of filled) translations[l] = { name: text[l].name.trim(), description: text[l].description.trim() }
    const inside = parent === NONE ? "" : parent
    if (!edit)
      return m.create.mutate(
        {
          translations,
          icon: (icon as HelpIcon) || undefined,
          parent_id: inside || undefined,
          position: siblings(all, inside || undefined).length,
        },
        { onSuccess: onClose }
      )
    const removed = Object.keys(edit.translations).filter((l) => !translations[l])
    m.update.mutate(
      {
        id: edit.id,
        body: {
          translations,
          remove_locales: removed.length ? removed : undefined,
          icon: (icon as HelpIcon) || null,
          ...(inside !== (edit.parent_id ?? "") ? { parent_id: inside || null } : {}),
        },
      },
      { onSuccess: onClose }
    )
  }
  return (
    <LinkForm
      title={edit ? <Trans>Edit collection</Trans> : <Trans>New collection</Trans>}
      description={<Trans>A group of articles. One name is enough to start.</Trans>}
      submit={edit ? <Trans>Save</Trans> : <Trans>Create collection</Trans>}
      ready={filled.length > 0}
      busy={m.create.isPending || m.update.isPending}
      error={errorText(m.create.error ?? m.update.error)}
      onSubmit={submit}
      onClose={onClose}
    >
      {center.locales.length > 1 && (
        <Choices
          label={t`Language`}
          value={locale}
          options={center.locales.map((l) => [l, language(l)])}
          onChange={setLocale}
        />
      )}
      <LinkField id="collection-name" label={<Trans>Name</Trans>}>
        <Input
          id="collection-name"
          value={text[locale].name}
          maxLength={100}
          autoFocus
          dir="auto"
          placeholder={t`Getting started`}
          onChange={(e) => set({ name: e.target.value })}
        />
      </LinkField>
      <LinkField id="collection-description" label={<Trans>Description</Trans>}>
        <Textarea
          id="collection-description"
          value={text[locale].description}
          maxLength={500}
          dir="auto"
          onChange={(e) => set({ description: e.target.value })}
        />
      </LinkField>
      {nests && (
        <LinkField id="collection-parent" label={<Trans>Inside</Trans>}>
          <PickSelect
            id="collection-parent"
            value={parent}
            options={[[NONE, t`Top level`], ...parents.map((c): [string, string] => [c.id, collectionName(c, main)])]}
            onChange={setParent}
          />
        </LinkField>
      )}
      <LinkField id="collection-icon" label={<Trans>Icon</Trans>}>
        <ToggleGroup
          id="collection-icon"
          aria-label={t`Icon`}
          className="flex-wrap"
          value={icon ? [icon] : []}
          onValueChange={([next = ""]: string[]) => setIcon(next)}
        >
          {Object.entries(ICON_COMPONENTS).map(([name, Icon]) => (
            <ToggleGroupItem
              key={name}
              value={name}
              aria-label={icons[name as HelpIcon]}
              title={icons[name as HelpIcon]}
            >
              <Icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </LinkField>
    </LinkForm>
  )
}
