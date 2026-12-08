import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { FilePlusIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useNavigate } from "react-router"

import { scoped } from "@/app/places"
import { BackButton } from "@/components/BackButton"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Facts } from "@/components/Facts"
import { LineTabs } from "@/components/LineTabs"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { useTemplates } from "@/features/designs/designQueries"
import { NewDesignDialog, NewDesignForm } from "@/features/designs/NewDesignDialog"
import { useCategory, useTemplateLocales } from "@/features/designs/text"
import { useAddress } from "@/hooks/use-address"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { EmailTemplate, EmailTemplateLocale } from "@/lib/api"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const KINDS = ["newsletter", "product", "announcement", "onboarding", "event", "digest"]
const BLANK = "blank"

function Tile({
  title,
  tag,
  text,
  chosen,
  onOpen,
  children,
}: {
  title: React.ReactNode
  tag?: React.ReactNode
  text: React.ReactNode
  chosen: boolean
  onOpen: () => void
  children: React.ReactNode
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={chosen}
        className="group flex w-full flex-col gap-2 text-start outline-none"
        onClick={onOpen}
      >
        <span
          className={cn(
            "grid aspect-3/4 w-full place-items-center overflow-hidden rounded-lg border bg-muted group-hover:border-ring group-focus-visible:ring-2 group-focus-visible:ring-ring",
            chosen && "border-primary ring-2 ring-primary"
          )}
        >
          {children}
        </span>
        <span className="flex flex-col gap-0.5 text-sm">
          <span className="flex items-center justify-between gap-2">
            <span className="font-medium">{title}</span>
            {tag && <span className="shrink-0 rounded-full border px-2 text-xs leading-5">{tag}</span>}
          </span>
          <span className="line-clamp-2 text-muted-foreground">{text}</span>
        </span>
      </button>
    </li>
  )
}

function Selected({
  template,
  locale,
  onClose,
}: {
  template: EmailTemplate | "blank" | undefined
  locale: EmailTemplateLocale
  onClose: () => void
}) {
  const { t } = useLingui()
  const category = useCategory()
  const language = useTemplateLocales()
  if (!template)
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>Pick a template to see it here and make a design from it.</Trans>
      </p>
    )
  const tpl = template === "blank" ? null : template
  const title = tpl?.name
  return (
    <div className="flex flex-col gap-4 lg:sticky lg:top-0">
      <Side title={<Trans>Selected template</Trans>}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-medium">{title ?? <Trans>Empty page</Trans>}</h2>
          {tpl && <span className="rounded-full border px-2 text-xs leading-5">{category(tpl.category)}</span>}
        </div>
        {tpl && (
          <div className="max-h-96 overflow-hidden rounded-lg border bg-muted">
            <img src={tpl.preview_url} alt="" className="w-full object-cover object-top" />
          </div>
        )}
      </Side>
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-medium">
          {title ? <Trans>Use the “{title}” template</Trans> : <Trans>Start from an empty page</Trans>}
        </h3>
        <NewDesignForm key={tpl?.slug ?? "blank"} template={tpl} locale={locale} onClose={onClose} />
      </section>
      {tpl && (
        <Facts
          rows={[[t`Languages`, tpl.locales.map((l) => language.find((x) => x.value === l)?.label ?? l).join(", ")]]}
        />
      )}
    </div>
  )
}

export function GalleryPage() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const { params, set } = useAddress()
  const product = useProduct().id
  const category = useCategory()
  const locales = useTemplateLocales()
  const wanted = params.get("locale") ?? i18n.locale
  const locale: EmailTemplateLocale = locales.find((l) => l.value === wanted)?.value ?? "en"
  const templates = useTemplates(locale)
  const [kind, setKind] = useState("all")
  const all = templates.data ?? []
  const kinds = [...new Set([...KINDS.filter((k) => all.some((x) => x.category === k)), ...all.map((x) => x.category)])]
  const slug = params.get("template") ?? ""
  const asked = all.find((x) => x.slug === slug)
  const unknown = !!slug && slug !== BLANK && !!templates.data && !asked
  const open = (tpl: EmailTemplate | null) => set({ template: tpl?.slug ?? BLANK })
  const wide = useMediaQuery("(min-width: 1024px)")
  const picked = slug === BLANK ? "blank" : asked
  if (!canManage) return <Navigate to="/broadcasts/designs" replace />
  const shown = all.filter((x) => kind === "all" || x.category === kind)
  return (
    <Page
      title={t`New design`}
      heading={<Trans>Template gallery</Trans>}
      back={
        <BackButton onClick={() => void navigate(scoped("/broadcasts/designs", product))}>
          <Trans>Designs</Trans>
        </BackButton>
      }
      actions={
        <Button variant="outline" onClick={() => open(null)}>
          <Trans>Start from an empty page</Trans>
        </Button>
      }
      aside={wide && <Selected template={picked} locale={locale} onClose={() => set({ template: "" })} />}
    >
      <p className="-mt-2 text-sm text-muted-foreground">
        <Trans>Pick a template; it is copied as a design and you can change everything in it.</Trans>
      </p>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <LineTabs
          className="min-w-0 flex-1"
          label={t`Kind`}
          value={kind}
          tabs={[["all", t`Every kind`], ...kinds.map((k) => [k, category(k)] as const)]}
          onChange={setKind}
        />
        <Choices
          size="sm"
          label={t`Template language`}
          value={locale}
          options={locales.map((l) => [l.value, l.label] as const)}
          onChange={(v) => set({ locale: v })}
        />
      </div>
      {unknown && (
        <Alert>
          <TriangleAlertIcon />
          <AlertDescription>
            <Trans>This server does not have the template “{slug}”. It may need a newer Yuva.</Trans>
          </AlertDescription>
        </Alert>
      )}
      <ErrorAlert error={templates.error} />
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
        {kind === "all" && (
          <Tile
            title={<Trans>Empty page</Trans>}
            text={<Trans>Build it yourself from blocks</Trans>}
            chosen={slug === BLANK}
            onOpen={() => open(null)}
          >
            <FilePlusIcon className="size-8 text-muted-foreground" />
          </Tile>
        )}
        {templates.isPending && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-3/4 w-full" />)}
        {shown.map((x) => {
          const title = x.name
          return (
            <Tile
              key={x.slug}
              title={title}
              tag={category(x.category)}
              text={x.locales.includes(locale) ? x.description : <Trans>Text in English</Trans>}
              chosen={slug === x.slug}
              onOpen={() => open(x)}
            >
              <img
                src={x.preview_url}
                alt={t`Preview of ${title}`}
                loading="lazy"
                className="size-full object-cover object-top"
              />
            </Tile>
          )
        })}
      </ul>
      {!wide && (asked || slug === BLANK) && (
        <NewDesignDialog key={slug} template={asked ?? null} locale={locale} onClose={() => set({ template: "" })} />
      )}
    </Page>
  )
}
