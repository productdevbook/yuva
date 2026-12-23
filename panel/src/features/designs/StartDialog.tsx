import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { designLink, useCreateDesign, useTemplates } from "@/features/designs/designQueries"
import { useTemplateLocales } from "@/features/designs/text"
import type { EmailTemplateLocale } from "@/lib/api"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

const BLANK = "blank"

export function StartDialog({ gallery, onClose }: { gallery: string; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const { replace } = useRouter()
  const locales = useTemplateLocales()
  const locale: EmailTemplateLocale = locales.find((l) => l.value === i18n.locale)?.value ?? "en"
  const templates = useTemplates(locale)
  const inboxes = useInboxes().data ?? []
  const scope = useProductInbox()
  const inboxId = scope || (inboxes.length === 1 ? inboxes[0].id : undefined)
  const accent = inboxes.find((i) => i.id === inboxId)?.branding.color
  const create = useCreateDesign()
  const all = templates.data ?? []
  const [picked, setPicked] = useState<string>("")
  const chosen = picked || all[0]?.slug || BLANK
  const tpl = all.find((x) => x.slug === chosen)
  const options = [
    ...all.map((x) => ({
      value: x.slug,
      title: x.name,
      hint: x.locales.includes(locale) ? x.description : t`Text in English`,
    })),
    { value: BLANK, title: t`Blank`, hint: t`Start with your own blocks` },
  ]
  return (
    <PanelDialog
      title={<Trans>What would you like to start with?</Trans>}
      className="sm:max-w-[640px]"
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            {
              name: tpl?.name ?? t`Untitled design`,
              inbox_id: inboxId,
              template: tpl
                ? {
                    slug: tpl.slug,
                    locale: tpl.locales.includes(locale) ? locale : (tpl.locales[0] ?? "en"),
                    branding: accent ? { accent } : undefined,
                  }
                : undefined,
            },
            { onSuccess: (d) => void replace(designLink(d.id), { block: false }) }
          )
        }}
      >
        {templates.isPending ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : (
          <RadioGroup
            aria-label={t`Template`}
            value={chosen}
            onValueChange={(v) => setPicked(v as string)}
            className="grid gap-2 sm:grid-cols-2"
          >
            {options.map((o) => (
              <label
                key={o.value}
                htmlFor={`start-${o.value}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-data-checked:border-primary has-data-checked:bg-primary/5"
              >
                <RadioGroupItem id={`start-${o.value}`} value={o.value} className="mt-0.5" />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{o.title}</span>
                  <span className="text-[13px] text-ink-quiet">{o.hint}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
        )}
        <ErrorAlert error={templates.error ?? create.error} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
          <span className="me-auto text-[13px] text-ink-quiet">
            {accent ? <Trans>The product’s colour comes by itself.</Trans> : null}{" "}
            <Link to={gallery} className="text-link hover:underline">
              <Trans>Browse the gallery</Trans>
            </Link>
          </span>
          <Button type="button" variant="outline" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" disabled={create.isPending || templates.isPending}>
            <Trans>Start with this</Trans>
          </Button>
        </div>
      </form>
    </PanelDialog>
  )
}
