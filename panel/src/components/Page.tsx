import { usePlacePage } from "@/app/PlaceTabs"
import { cn } from "@/lib/utils"

export function Page({
  title,
  heading: named,
  note,
  actions,
  meta,
  nav,
  tabs,
  back,
  measure,
  aside,
  scroller,
  children,
}: {
  title: React.ReactNode
  heading?: React.ReactNode
  note?: React.ReactNode
  actions?: React.ReactNode
  meta?: React.ReactNode
  nav?: React.ReactNode
  tabs?: React.ReactNode
  back?: React.ReactNode
  measure?: string
  aside?: React.ReactNode
  scroller?: React.Ref<HTMLDivElement>
  children: React.ReactNode
}) {
  const here = usePlacePage().page
  const heading = named ?? (tabs && here ? here.label : title)
  const body = aside ? (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_296px]">
      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">{children}</div>
      <aside className="flex min-w-0 flex-col gap-5 max-lg:border-t max-lg:pt-6">{aside}</aside>
    </div>
  ) : (
    children
  )
  const item = !!back || !!meta || !!nav
  const head = item ? (
    <div className="flex flex-col">
      {back && <div className="mb-1">{back}</div>}
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <h1 className="min-w-0 flex-1 text-2xl leading-tight font-normal break-words md:text-[2rem]" dir="auto">
          {heading}
          {note !== undefined && <span className="ms-2 font-light text-muted-foreground tabular-nums">{note}</span>}
        </h1>
        <div className="flex items-center gap-2 empty:hidden md:mt-1">{actions}</div>
      </header>
      {meta && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">{meta}</div>
      )}
      {nav ? <div className="mt-4">{nav}</div> : <div className="mt-4 border-b" />}
    </div>
  ) : (
    <>
      <header className="flex min-h-9 flex-wrap items-center gap-2">
        <h1 className="min-w-0 truncate text-xl font-medium" dir="auto">
          {heading}
          {note !== undefined && (
            <span className="ms-2 text-base font-normal text-muted-foreground tabular-nums">{note}</span>
          )}
        </h1>
        <div className="ms-auto flex items-center gap-2 empty:hidden">{actions}</div>
      </header>
    </>
  )
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 lg:gap-6 lg:p-6">
        {tabs ? (
          <div className="grid items-start gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
            {tabs}
            <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
              {head}
              {body}
            </div>
          </div>
        ) : (
          <div className={cn("mx-auto flex w-full flex-col gap-4 lg:gap-6", !aside && measure)}>
            {head}
            {body}
          </div>
        )}
      </div>
    </div>
  )
}
