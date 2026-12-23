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

export const pageFrame =
  "mx-auto flex w-full max-w-[1328px] flex-col px-8 pt-6 pb-12 max-xl:px-6 max-sm:px-4 max-sm:pt-4 max-sm:pb-24"

export const pageTitle = "min-w-0 text-2xl leading-8 font-semibold tracking-[-0.02em] break-words"

export function Trail({ trail }: { trail: Crumb[] }) {
  const { t } = useLingui()
  const up = trail.at(-1)
  if (!up) return null
  return (
    <nav aria-label={t`Breadcrumb`} className="mb-1 flex min-w-0 items-center gap-1 text-ink-quiet">
      <Link
        to={up.to}
        className="-ms-1 flex min-h-11 items-center gap-1 rounded-lg px-1 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
      >
        <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
        {up.label}
      </Link>
      {trail.map((c, n) => (
        <span key={n} className="flex min-w-0 items-center gap-1 max-sm:hidden">
          <Link to={c.to} className="truncate outline-none hover:text-ink hover:underline focus-visible:underline">
            {c.label}
          </Link>
          <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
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
        <Button variant="outline" size="icon" className="max-sm:size-11" aria-label={t`More actions`}>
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
    <div className="flex flex-col">
      {trail && <Trail trail={trail} />}
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className={cn("me-auto flex min-w-0 flex-col", hideTitleOnPhone && "max-sm:hidden")}>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {lead}
            <h1 className={pageTitle} dir="auto">
              {title}
              {count !== undefined && count !== null && (
                <span className="ms-2 font-normal text-ink-quiet tabular-nums">{count}</span>
              )}
            </h1>
            {badges && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{badges}</div>}
          </div>
          {sub && <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-quiet">{sub}</div>}
        </div>
        {(actions || !!menu?.length) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>a]:min-h-11 max-sm:[&>a]:flex-1 max-sm:[&>button]:min-h-11 max-sm:[&>button:not([aria-haspopup])]:flex-1">
            {actions}
            <PageMenu menu={menu} />
          </div>
        )}
      </header>
    </div>
  )
}

export function FactsPane({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <aside
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card [&>*+*]:border-t [&>:not([data-side])]:p-4",
        className
      )}
    >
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
  titleOnPhone?: boolean
  children: React.ReactNode
}) {
  const { i18n } = useLingui()
  usePhoneFrame(phone ?? (back || crumbs ? { header: false, tabBar: false } : {}))
  const here = usePlacePage().page
  const heading = named ?? (tabs && here ? here.label : title)
  const body = aside ? (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_316px] max-xl:lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
      <FactsPane className={asideFirst ? "max-lg:order-first" : undefined}>{aside}</FactsPane>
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
        <div className={cn(pageFrame, "grid flex-1 grid-cols-1 gap-6 md:grid-cols-[13rem_minmax(0,1fr)]")}>
          <div className="min-w-0 md:sticky md:top-6 md:self-start">{tabs}</div>
          <div className="flex min-w-0 flex-col">{column()}</div>
        </div>
      </div>
    )
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <div className={pageFrame}>{column(aside || rail ? undefined : measure)}</div>
    </div>
  )
}
