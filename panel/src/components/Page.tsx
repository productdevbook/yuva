import { useLingui } from "@lingui/react/macro"

import { usePhoneFrame, type PhoneFrame } from "@/app/frame"
import { usePlacePage } from "@/app/PlaceTabs"
import { PageBar, type BarMenuItem, type Crumb } from "@/components/PageBar"
import { cn } from "@/lib/utils"

export function Page({
  title,
  heading: named,
  note,
  count,
  sub,
  crumbs,
  actions,
  meta,
  nav,
  tabs,
  back,
  measure,
  aside,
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
  meta?: React.ReactNode
  nav?: React.ReactNode
  tabs?: React.ReactNode
  back?: React.ReactNode
  measure?: string
  aside?: React.ReactNode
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
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_296px]">
      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">{children}</div>
      <aside className="flex min-w-0 flex-col gap-5 max-lg:border-t max-lg:pt-6">{aside}</aside>
    </div>
  ) : (
    children
  )
  const item = !!back || !!meta || !!nav || !!crumbs
  const counted = count === undefined ? note : `· ${i18n.number(count)}`
  const head = item ? (
    <div className="flex flex-col">
      {back && <div className="mb-1">{back}</div>}
      <header className={cn("flex flex-wrap items-start gap-x-4 gap-y-2", !titleOnPhone && "max-sm:[&>h1]:hidden")}>
        <h1 className="min-w-0 flex-auto text-2xl leading-tight font-normal break-words md:text-[2rem]" dir="auto">
          {heading}
          {counted !== undefined && (
            <span className="ms-2 font-light text-muted-foreground tabular-nums">{counted}</span>
          )}
        </h1>
        {!crumbs && <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden md:mt-1">{actions}</div>}
      </header>
      {meta && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">{meta}</div>
      )}
      {nav ? <div className="mt-4">{nav}</div> : <div className="mt-4 border-b" />}
    </div>
  ) : (
    <div className="flex flex-col gap-1">
      <header
        className={cn(
          "flex min-h-9 flex-wrap items-center gap-2",
          !titleOnPhone && "max-sm:min-h-0 max-sm:[&>h1]:hidden"
        )}
      >
        <h1 className="min-w-0 truncate text-xl font-medium" dir="auto">
          {heading}
          {counted !== undefined && (
            <span className="ms-2 text-base font-normal text-muted-foreground tabular-nums">{counted}</span>
          )}
        </h1>
        <div className="ms-auto flex min-w-0 flex-wrap items-center gap-2 empty:hidden">{actions}</div>
      </header>
      {sub && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">{sub}</div>}
    </div>
  )
  const column = (width?: string) => (
    <div className={cn("mx-auto flex w-full flex-col gap-4 lg:gap-6", width)}>
      {head}
      {body}
    </div>
  )
  const bar = crumbs && (
    <PageBar trail={crumbs.trail} name={crumbs.name} badges={crumbs.badges} actions={actions} menu={crumbs.menu} />
  )
  if (tabs)
    return (
      <>
        {bar}
        <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="grid flex-1 grid-cols-1 md:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="px-4 pt-4 md:border-e md:bg-sidebar md:px-4 md:py-5 md:[&_[aria-current=page]]:bg-sidebar-accent">
              {tabs}
            </div>
            <div className="flex min-w-0 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
              <div className="mx-auto w-full max-w-6xl">{column()}</div>
            </div>
          </div>
        </div>
      </>
    )
  return (
    <>
      {bar}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 lg:gap-6 lg:p-6">
          {column(aside ? undefined : measure)}
        </div>
      </div>
    </>
  )
}
