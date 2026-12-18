import { Trans, useLingui } from "@lingui/react/macro"
import { ImageUpIcon, XIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { IconButton } from "@/components/IconButton"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ColorField } from "@/features/designs/designer/ColorField"
import { designLink, useCreateDesign } from "@/features/designs/designQueries"
import { useTemplateLocales } from "@/features/designs/text"
import type { EmailImage, EmailTemplate, EmailTemplateLocale } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

const ImageLibrary = lazy(() =>
  import("@/features/designs/designer/ImageLibrary").then((m) => ({ default: m.ImageLibrary }))
)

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
  const { replace } = useRouter()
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
  const [accent, setAccent] = useState<string | undefined>()
  const [logo, setLogo] = useState<EmailImage | null>(null)
  const [choosing, setChoosing] = useState(false)
  const branding = accent || logo ? { accent, logo_image_id: logo?.id } : undefined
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
              ? { slug: template.slug, locale: base, locales: others.length > 0 ? others : undefined, branding }
              : undefined,
          },
          { onSuccess: (d) => void replace(designLink(d.id), { block: false }) }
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
        {template && (
          <FieldSet>
            <FieldLegend variant="label">
              <Trans>Colour and logo</Trans>
            </FieldLegend>
            <FieldDescription>
              <Trans>
                Optional. The accent colour is used for buttons and links, and the logo replaces the template’s.
              </Trans>
            </FieldDescription>
            <ColorField label={<Trans>Accent colour</Trans>} value={accent} onChange={setAccent} clearable />
            <div className="flex flex-wrap items-center gap-3">
              {logo && (
                <img src={logo.url} alt="" className="h-10 max-w-32 rounded-md border bg-muted object-contain" />
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => setChoosing(true)}>
                <ImageUpIcon data-icon="inline-start" />
                {logo ? <Trans>Change logo</Trans> : <Trans>Pick or upload a logo</Trans>}
              </Button>
              {logo && (
                <IconButton size="icon-xs" label={t`Remove the logo`} onClick={() => setLogo(null)}>
                  <XIcon />
                </IconButton>
              )}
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
      {choosing && (
        <Suspense fallback={null}>
          <ImageLibrary
            current={logo?.id}
            onPick={(image) => {
              setLogo(image)
              setChoosing(false)
            }}
            onClose={() => setChoosing(false)}
            finalFocus={() => true}
          />
        </Suspense>
      )}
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
