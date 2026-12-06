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
import { PickSelect } from "@/components/PickSelect"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { useTemplates } from "@/features/designs/designQueries"
import { NewDesignDialog } from "@/features/designs/NewDesignDialog"
import { useCategory, useTemplateLocales } from "@/features/designs/text"
import { useAddress } from "@/hooks/use-address"
import type { EmailTemplate, EmailTemplateLocale } from "@/lib/api"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"

const KINDS = ["newsletter", "product", "announcement", "onboarding", "event", "digest"]
const BLANK = "blank"

function Tile({
  title,
  text,
  onOpen,
  children,
}: {
  title: React.ReactNode
  text: React.ReactNode
  onOpen: () => void
  children: React.ReactNode
}) {
  return (
    <li>
      <button type="button" className="group flex w-full flex-col gap-2 text-start outline-none" onClick={onOpen}>
        <span className="grid aspect-3/4 w-full place-items-center overflow-hidden rounded-lg border bg-muted group-hover:border-ring group-focus-visible:ring-2 group-focus-visible:ring-ring">
          {children}
        </span>
        <span className="flex flex-col text-sm">
          <span className="font-medium">{title}</span>
          <span className="text-muted-foreground">{text}</span>
        </span>
      </button>
    </li>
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
  if (!canManage) return <Navigate to="/broadcasts/designs" replace />
  return (
    <Page
      title={t`New design`}
      back={
        <BackButton onClick={() => void navigate(scoped("/broadcasts/designs", product))}>
          <Trans>Designs</Trans>
        </BackButton>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Choices
          label={t`Kind`}
          value={kind}
          options={[["all", t`Every kind`], ...kinds.map((k) => [k, category(k)] as const)]}
          onChange={setKind}
        />
        <div className="w-36">
          <PickSelect
            label={t`Template language`}
            value={locale}
            options={locales.map((l) => [l.value, l.label])}
            onChange={(v) => set({ locale: v })}
          />
        </div>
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
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
        {kind === "all" && (
          <Tile
            title={<Trans>Empty page</Trans>}
            text={<Trans>Build it yourself from blocks</Trans>}
            onOpen={() => open(null)}
          >
            <FilePlusIcon className="size-8 text-muted-foreground" />
          </Tile>
        )}
        {templates.isPending && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-3/4 w-full" />)}
        {all
          .filter((x) => kind === "all" || x.category === kind)
          .map((x) => {
            const title = x.name
            return (
              <Tile
                key={x.slug}
                title={title}
                text={x.locales.includes(locale) ? category(x.category) : <Trans>Text in English</Trans>}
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
      {(asked || slug === BLANK) && (
        <NewDesignDialog key={slug} template={asked ?? null} locale={locale} onClose={() => set({ template: "" })} />
      )}
    </Page>
  )
}
