import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon } from "lucide-react"
import { Link } from "react-router"

import { scoped } from "@/app/places"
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
  const crumb = "shrink-0 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2"
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-4 py-2 lg:px-6">
        <nav aria-label={t`Breadcrumb`} className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <Link
            to={scoped(place.to, product)}
            aria-label={t`Back to ${place.label}`}
            className={cn(crumb, "-ms-1 grid size-10 place-items-center md:hidden")}
          >
            <ChevronLeftIcon className="size-5 rtl:rotate-180" />
          </Link>
          <Link to={scoped(SUMMARY, product)} className={cn(crumb, "max-md:hidden")}>
            {t`Public pages`}
          </Link>
          <span aria-hidden className="text-muted-foreground/60 max-md:hidden">
            /
          </span>
          <Link to={scoped(place.to, product)} className={cn(crumb, "max-md:hidden")}>
            {place.label}
          </Link>
          <span aria-hidden className="text-muted-foreground/60 max-md:hidden">
            /
          </span>
          <span aria-current="page" className="min-w-0 truncate font-medium" dir="auto">
            {title}
          </span>
          {badges && <span className="flex shrink-0 items-center gap-1.5 max-sm:hidden">{badges}</span>}
        </nav>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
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
