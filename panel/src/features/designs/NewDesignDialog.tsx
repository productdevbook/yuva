import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { designLink, useCreateDesign } from "@/features/designs/designQueries"
import { useTemplateLocales } from "@/features/designs/text"
import type { EmailTemplate, EmailTemplateLocale } from "@/lib/api"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

const WORKSPACE = "workspace"

export function NewDesignDialog({
  template,
  locale,
  onClose,
}: {
  template: EmailTemplate | null
  locale: EmailTemplateLocale
  onClose: () => void
}) {
  const title = template?.name
  return (
    <PanelDialog
      title={title ? <Trans>Use “{title}”</Trans> : <Trans>New design</Trans>}
      description={
        title ? (
          <Trans>Its images are copied into your workspace’s images. You can change everything after.</Trans>
        ) : (
          <Trans>Start from an empty mail with simple colours.</Trans>
        )
      }
      onClose={onClose}
    >
      <NewDesignForm template={template} locale={locale} onClose={onClose} />
    </PanelDialog>
  )
}

export function NewDesignForm({
  template,
  locale,
  onClose,
}: {
  template: EmailTemplate | null
  locale: EmailTemplateLocale
  onClose: () => void
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const inboxes = useInboxes().data ?? []
  const scope = useProductInbox()
  const create = useCreateDesign()
  const offered = useTemplateLocales().filter((l) => template?.locales.includes(l.value))
  const [name, setName] = useState(template?.name ?? t`Untitled design`)
  const [picked, setPicked] = useState<string | null>(null)
  const inbox = picked ?? (scope || (inboxes.length === 1 ? inboxes[0].id : WORKSPACE))
  const [languages, setLanguages] = useState<EmailTemplateLocale[]>(() => [
    !template || template.locales.includes(locale) ? locale : (offered[0]?.value ?? "en"),
  ])
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        const [base, ...others] = languages
        create.mutate(
          {
            name: name.trim(),
            inbox_id: inbox === WORKSPACE ? undefined : inbox,
            template: template
              ? { slug: template.slug, locale: base, locales: others.length > 0 ? others : undefined }
              : undefined,
          },
          { onSuccess: (d) => void navigate(designLink(d.id), { replace: true }) }
        )
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="new-design-name">
            <Trans>Name</Trans>
          </FieldLabel>
          <Input
            id="new-design-name"
            autoFocus
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {offered.length > 1 && (
          <FieldSet>
            <FieldLegend variant="label">
              <Trans>Languages</Trans>
            </FieldLegend>
            <FieldDescription>
              <Trans>One design with a version per language. The first one you pick is the base.</Trans>
            </FieldDescription>
            <div className="flex flex-wrap gap-5">
              {offered.map(({ value, label }) => {
                const on = languages.includes(value)
                return (
                  <Field key={value} orientation="horizontal" className="w-auto">
                    <Checkbox
                      id={`new-design-${value}`}
                      checked={on}
                      disabled={on && languages.length === 1}
                      onCheckedChange={() =>
                        setLanguages(on ? languages.filter((l) => l !== value) : [...languages, value])
                      }
                    />
                    <FieldLabel htmlFor={`new-design-${value}`} className="font-normal">
                      {label}
                      {languages[0] === value && languages.length > 1 && (
                        <span className="text-muted-foreground">
                          <Trans>Base</Trans>
                        </span>
                      )}
                    </FieldLabel>
                  </Field>
                )
              })}
            </div>
          </FieldSet>
        )}
        {inboxes.length > 0 && (
          <Field>
            <FieldLabel htmlFor="new-design-inbox">
              <Trans>Inbox</Trans>
            </FieldLabel>
            <PickSelect
              id="new-design-inbox"
              value={inbox}
              options={[[WORKSPACE, t`Whole workspace`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
              onChange={setPicked}
            />
            <FieldDescription>
              <Trans>The inbox’s sender details fill the footer every mail gets.</Trans>
            </FieldDescription>
          </Field>
        )}
      </FieldGroup>
      <ErrorAlert error={create.error} />
      <SubmitRow
        submit={<Trans>Create and edit</Trans>}
        busy={create.isPending}
        ready={!!name.trim()}
        onCancel={onClose}
      />
    </form>
  )
}
