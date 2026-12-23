import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, ChevronRightIcon, EllipsisIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { usePhoneFrame, type PhoneFrame } from "@/app/frame"
import { usePlacePage } from "@/app/PlaceTabs"
import { MenuButton } from "@/components/MenuButton"
import type { BarMenuItem, Crumb } from "@/components/PageBar"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { cn } from "@/lib/utils"

const BarMenuItems = lazy(() => import("@/components/BarMenuItems").then((m) => ({ default: m.BarMenuItems })))

export const pageFrame = "y-mn flex flex-col"

export const pageTitle = "min-w-0 text-2xl leading-8 font-semibold tracking-[-0.02em] break-words"

export function Trail({ trail }: { trail: Crumb[] }) {
  const { t } = useLingui()
  const up = trail.at(-1)
  if (!up) return null
  return (
    <nav aria-label={t`Breadcrumb`} className="y-crumb y-s13">
      <Link to={up.to} className="flex min-h-11 items-center gap-1 sm:hidden">
        <ChevronLeftIcon aria-hidden className="y-i rtl:rotate-180" size={16} />
        {up.label}
      </Link>
      {trail.map((c, n) => (
        <span key={n} className="flex min-w-0 items-center gap-1 max-sm:hidden">
          <Link to={c.to} className="y-el">
            {c.label}
          </Link>
          <ChevronRightIcon aria-hidden className="y-i rtl:rotate-180" size={14} />
        </span>
      ))}
    </nav>
  )
}

export function PageMenu({ menu }: { menu?: BarMenuItem[] }) {
  const { t } = useLingui()
  if (!menu?.length) return null
  return (
    <MenuButton
      align="end"
      button={
        <Button variant="outline" size="icon" aria-label={t`More actions`}>
          <EllipsisIcon />
        </Button>
      }
    >
      <BarMenuItems items={menu} />
    </MenuButton>
  )
}

export function PageHead({
  title,
  count,
  badges,
  sub,
  actions,
  trail,
  menu,
  lead,
  hideTitleOnPhone,
}: {
  title: React.ReactNode
  count?: React.ReactNode
  badges?: React.ReactNode
  sub?: React.ReactNode
  actions?: React.ReactNode
  trail?: Crumb[]
  menu?: BarMenuItem[]
  lead?: React.ReactNode
  hideTitleOnPhone?: boolean
}) {
  return (
    <div className="y-ph mb-0">
      <div className={cn("y-col", hideTitleOnPhone && "max-sm:hidden")}>
        {trail && <Trail trail={trail} />}
        <h1 className={pageTitle} dir="auto">
          {lead}
          {title}
          {count !== undefined && count !== null && <span className="y-q font-normal">{count}</span>}
          {badges}
        </h1>
        {sub && <p className="y-mt4 flex flex-wrap items-center gap-x-3 gap-y-1">{sub}</p>}
      </div>
      {(actions || !!menu?.length) && (
        <div className="y-acts flex flex-wrap items-center gap-2">
          {actions}
          <PageMenu menu={menu} />
        </div>
      )}
    </div>
  )
}

export function FactsPane({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <aside className={cn("y-cd y-side flex flex-col [&>*+*]:border-t [&>:not([data-side])]:p-4", className)}>
      {children}
    </aside>
  )
}

export function Page({
  title,
  heading: named,
  note,
  count,
  sub,
  crumbs,
  actions,
  menu,
  meta,
  nav,
  tabs,
  back,
  measure,
  aside,
  asideFirst = true,
  rail,
  scroller,
  phone,
  page,
  titleOnPhone = true,
  children,
}: {
  title: React.ReactNode
  heading?: React.ReactNode
  note?: React.ReactNode
  count?: number
  sub?: React.ReactNode
  crumbs?: { trail?: Crumb[]; name: React.ReactNode; badges?: React.ReactNode; menu?: BarMenuItem[] }
  actions?: React.ReactNode
  menu?: BarMenuItem[]
  meta?: React.ReactNode
  nav?: React.ReactNode
  tabs?: React.ReactNode
  back?: React.ReactNode
  measure?: string
  aside?: React.ReactNode
  asideFirst?: boolean
  rail?: React.ReactNode
  scroller?: React.Ref<HTMLDivElement>
  phone?: PhoneFrame
  page?: string
  titleOnPhone?: boolean
  children: React.ReactNode
}) {
  const { i18n } = useLingui()
  usePhoneFrame(phone ?? (back || crumbs ? { header: false, tabBar: false } : {}))
  const here = usePlacePage().page
  const heading = named ?? (tabs && here ? here.label : title)
  const body = aside ? (
    <div className="y-rec">
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
      <FactsPane className={asideFirst ? undefined : "max-sm:order-none"}>{aside}</FactsPane>
    </div>
  ) : rail ? (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
      <div className="flex min-w-0 flex-col gap-4">{rail}</div>
    </div>
  ) : (
    children
  )
  const short = typeof note === "number" || (typeof note === "string" && note.length <= 12)
  const counted = count === undefined ? (short ? note : undefined) : i18n.number(count)
  const quiet = !short && note ? note : undefined
  const line =
    quiet && (meta ?? sub) ? (
      <>
        <span>{quiet}</span>
        {meta ?? sub}
      </>
    ) : (
      (meta ?? sub ?? quiet)
    )
  const head = (
    <div className="flex flex-col">
      {back && !crumbs && <div className="mb-1">{back}</div>}
      <PageHead
        title={crumbs ? (named ?? title) : heading}
        count={crumbs ? undefined : counted}
        badges={crumbs?.badges}
        trail={crumbs?.trail}
        menu={crumbs?.menu ?? menu}
        actions={actions}
        sub={line}
        hideTitleOnPhone={!titleOnPhone}
      />
      {nav && <div className="mt-4">{nav}</div>}
    </div>
  )
  const column = (width?: string) => (
    <div className={cn("mx-auto flex w-full flex-col gap-4", width)}>
      {head}
      {body}
    </div>
  )
  if (tabs)
    return (
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="y-mn grid flex-1 grid-cols-1 gap-6 md:grid-cols-[13rem_minmax(0,1fr)]" data-page={page}>
          <div className="min-w-0 md:sticky md:top-6 md:self-start">{tabs}</div>
          <div className="flex min-w-0 flex-col">{column()}</div>
        </div>
      </div>
    )
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <div className="y-mn" data-page={page}>
        {column(aside || rail ? undefined : measure)}
      </div>
    </div>
  )
}
