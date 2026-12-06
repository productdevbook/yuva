import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Field, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { LabelPicker } from "@/features/changelog/LabelPicker"
import { useCreateEntry } from "@/features/changelog/queries"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import { useGo } from "@/features/public/useGo"
import type { Changelog, ChangelogLabel } from "@/lib/api"

export function NewEntry({ changelogs, onClose }: { changelogs: Changelog[]; onClose: () => void }) {
  const { go } = useGo()
  const errorText = usePublicError()
  const [id, setId] = useState(changelogs[0].id)
  const changelog = changelogs.find((c) => c.id === id) ?? changelogs[0]
  const create = useCreateEntry(changelog.id)
  const [title, setTitle] = useState("")
  const [labels, setLabels] = useState<ChangelogLabel[]>(["new"])
  const locale = changelog.default_locale
  return (
    <LinkForm
      title={<Trans>New post</Trans>}
      description={<Trans>Start with a title. You write the text next.</Trans>}
      submit={<Trans>Create post</Trans>}
      ready={title.trim().length >= 3}
      busy={create.isPending}
      error={errorText(create.error)}
      onClose={onClose}
      onSubmit={() =>
        create.mutate(
          { locale, title: title.trim(), labels },
          { onSuccess: (e) => go(`/updates/${changelog.id}/entries/${e.id}`, { locale }) }
        )
      }
    >
      {changelogs.length > 1 && (
        <LinkField id="entry-changelog" label={<Trans>Product</Trans>}>
          <PickSelect
            id="entry-changelog"
            value={changelog.id}
            options={changelogs.map((c) => [c.id, c.name])}
            onChange={setId}
          />
        </LinkField>
      )}
      <LinkField id="entry-title" label={<Trans>Title</Trans>}>
        <Input
          id="entry-title"
          value={title}
          maxLength={200}
          autoFocus
          dir="auto"
          onChange={(e) => setTitle(e.target.value)}
        />
      </LinkField>
      <Field>
        <FieldTitle>
          <Trans>Labels</Trans>
        </FieldTitle>
        <LabelPicker value={labels} onChange={setLabels} />
      </Field>
    </LinkForm>
  )
}
