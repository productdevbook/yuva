import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChipPick } from "@/components/ChipPick"
import { ErrorAlert } from "@/components/ErrorAlert"
import { ProductMark } from "@/components/ProductMark"
import { Segments } from "@/components/SettingsBlocks"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useCreateEntry, usePublishNew } from "@/features/changelog/queries"
import { LABELS, useLabelText } from "@/features/changelog/text"
import { usePublicError } from "@/features/public/errors"
import type { Changelog, ChangelogEntry, ChangelogLabel } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"
import { toast } from "@/lib/toast"

export function NewEntry({ changelogs, onClose }: { changelogs: Changelog[]; onClose: () => void }) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const labelText = useLabelText()
  const products = useProducts()
  const [id, setId] = useState(changelogs[0].id)
  const changelog = changelogs.find((c) => c.id === id) ?? changelogs[0]
  const create = useCreateEntry(changelog.id)
  const publish = usePublishNew(changelog.id)
  const [made, setMade] = useState<ChangelogEntry>()
  const [title, setTitle] = useState("")
  const [label, setLabel] = useState<ChangelogLabel>("new")
  const [body, setBody] = useState("")
  const locale = changelog.default_locale
  const busy = create.isPending || publish.isPending
  const ready = title.trim().length >= 3 && !busy
  const save = async (live: boolean) => {
    const entry =
      made ??
      (await create.mutateAsync({ locale, title: title.trim(), body: body.trim() || undefined, labels: [label] }))
    setMade(entry)
    if (live) await publish.mutateAsync(entry.id)
    toast(live ? t`Published` : t`Saved`)
    onClose()
  }
  const run = (live: boolean) => () => void save(live).catch(() => undefined)
  const nameOf = (c: Changelog) => productOf(products, c.inbox_id)?.inbox.name ?? c.name
  return (
    <SheetPage
      title={<Trans>New post</Trans>}
      onClose={onClose}
      footer={
        <span className="ms-auto flex gap-2">
          <Button variant="outline" disabled={!ready} onClick={run(false)}>
            {create.isPending && !made && <Spinner data-icon="inline-start" />}
            <Trans>Save draft</Trans>
          </Button>
          {changelog.can_publish && (
            <Button disabled={!ready} onClick={run(true)}>
              {publish.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Publish</Trans>
            </Button>
          )}
        </span>
      }
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="entry-title">
            <Trans>Title</Trans>
          </FieldLabel>
          <Input
            id="entry-title"
            value={title}
            maxLength={200}
            autoFocus
            dir="auto"
            disabled={!!made}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        {changelogs.length > 1 && (
          <Field>
            <FieldTitle>
              <Trans>Product</Trans>
            </FieldTitle>
            <ChipPick
              label={t`Product`}
              value={changelog.id}
              options={changelogs.map((c) => [
                c.id,
                <>
                  <ProductMark inbox={productOf(products, c.inbox_id)?.inbox} size="xs" />
                  {nameOf(c)}
                </>,
              ])}
              onChange={(v) => !made && setId(v)}
            />
          </Field>
        )}
        <Field>
          <FieldTitle>
            <Trans>Type</Trans>
          </FieldTitle>
          <Segments label={t`Type`} value={label} options={LABELS.map((l) => [l, labelText[l]])} onChange={setLabel} />
        </Field>
        <Field>
          <FieldLabel htmlFor="entry-body">
            <Trans>Text</Trans>
          </FieldLabel>
          <Textarea
            id="entry-body"
            dir="auto"
            maxLength={50000}
            className="min-h-40"
            value={body}
            disabled={!!made}
            onChange={(e) => setBody(e.target.value)}
          />
          <FieldDescription>
            <Trans>Markdown works.</Trans>
          </FieldDescription>
        </Field>
      </FieldGroup>
      <ErrorAlert error={errorText(create.error ?? publish.error)} />
    </SheetPage>
  )
}
