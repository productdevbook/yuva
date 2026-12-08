import { useLingui } from "@lingui/react/macro"

import { scoped } from "@/app/places"
import { PageBar } from "@/components/PageBar"
import { SUMMARY } from "@/features/public/PublicNav"
import { useProduct } from "@/lib/products"
import { cn } from "@/lib/utils"

export function ItemFrame({
  place,
  title,
  badges,
  actions,
  aside,
  wide,
  scroller,
  children,
}: {
  place: { to: string; label: string }
  title: string
  badges?: React.ReactNode
  actions?: React.ReactNode
  aside?: React.ReactNode
  wide?: boolean
  scroller?: React.Ref<HTMLDivElement>
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const product = useProduct().id
  return (
    <>
      <PageBar
        trail={[
          { label: t`Public pages`, to: scoped(SUMMARY, product) },
          { label: place.label, to: scoped(place.to, product) },
        ]}
        name={title}
        badges={badges && <span className="max-sm:hidden">{badges}</span>}
        actions={actions}
      />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            "mx-auto grid w-full items-start lg:grid-cols-[minmax(0,1fr)_300px]",
            wide ? "max-w-none" : "max-w-7xl"
          )}
        >
          <div className={cn("flex min-w-0 flex-col gap-5 p-4 lg:px-8 lg:py-6", !wide && "xl:px-12")}>{children}</div>
          {aside && (
            <aside className="flex min-w-0 flex-col gap-5 border-t p-4 lg:self-stretch lg:border-t-0 lg:border-s lg:px-6 lg:py-6">
              {aside}
            </aside>
          )}
        </div>
      </div>
    </>
  )
}

export function ItemTitle({ title, meta }: { title: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-1.5">
      <h1 className="text-2xl leading-tight font-semibold break-words md:text-[1.75rem]" dir="auto">
        {title}
      </h1>
      {meta && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground [&>*+*]:before:me-2 [&>*+*]:before:content-['·']">
          {meta}
        </p>
      )}
    </header>
  )
}
