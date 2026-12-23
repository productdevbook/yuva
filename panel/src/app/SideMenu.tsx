import { useLingui } from "@lingui/react/macro"
import { createContext, use } from "react"
import { Link, useRoute } from "@hamur/adapter-react"

import { pageAt, placeAt, scoped, usePlaces, within, type Place } from "@/app/places"
import { useDocsSites } from "@/features/docs/queries"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"
import { cn } from "@/lib/utils"

export const SlimContext = createContext(true)

export function useSlim() {
  return use(SlimContext)
}

export function slim(on: boolean, classes: string) {
  return on ? classes : ""
}

const link =
  "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start whitespace-nowrap text-ink outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring max-sm:h-11 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-quiet"

export function useNavLink() {
  return cn(link, slim(useSlim(), "sm:max-lg:justify-center sm:max-lg:px-0"))
}

export const navHere = "bg-card font-semibold shadow-[0_0_0_1px_var(--line)] hover:bg-card [&_svg]:text-brand"

export function NavCount({ count, here, label }: { count: number; here?: boolean; label?: string }) {
  const { i18n } = useLingui()
  const thin = useSlim()
  if (count <= 0) return null
  return (
    <span
      aria-label={label}
      className={cn(
        "ms-auto min-w-5 rounded-full px-1 text-center text-xs leading-[18px] font-semibold tabular-nums",
        slim(thin, "sm:max-lg:hidden"),
        here ? "bg-brand-tint text-brand-ink" : "bg-hover"
      )}
    >
      {new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count)}
    </span>
  )
}

export function NavItem({
  to,
  label,
  icon: Icon,
  here,
  count,
}: {
  to: string
  label: string
  icon?: Place["icon"]
  here: boolean
  count?: number
}) {
  const { t, i18n } = useLingui()
  const thin = useSlim()
  return (
    <Link to={to} title={label} aria-current={here ? "page" : undefined} className={cn(useNavLink(), here && navHere)}>
      {Icon && <Icon aria-hidden />}
      <span className={cn("min-w-0 truncate", slim(thin, "sm:max-lg:hidden"))}>{label}</span>
      {count !== undefined && <NavCount count={count} here={here} label={t`${i18n.number(count ?? 0)} waiting`} />}
    </Link>
  )
}

function useHere() {
  const { path } = useRoute()
  const places = usePlaces()
  const place = path.startsWith("/products/") ? places[0] : placeAt(places, path)
  return { path, places, place }
}

export function SideLinks() {
  const { path, places, place } = useHere()
  const thin = useSlim()
  const product = useProduct().id
  const waiting = useCounts(undefined, null).data?.all ?? 0
  const docs = (useDocsSites("", 30).data ?? [])
    .filter((s) => !product || s.inbox_id === product)
    .reduce((n, s) => n + s.unanswered_threads + s.pending_posts, 0)
  return (
    <>
      {places
        .filter((p) => !p.group && p.key !== "settings")
        .map((p) => (
          <NavItem
            key={p.key}
            to={p.key === "overview" && product ? `/products/${product}` : scoped(p.to, product)}
            label={p.label}
            icon={p.icon}
            here={place?.key === p.key}
            count={p.key === "inbox" ? waiting : undefined}
          />
        ))}
      {places
        .filter((p) => p.group)
        .map((p) => {
          const listed = p.pages.filter((page) => page.side !== false)
          const open = place?.key === p.key ? pageAt(listed, path)?.to : undefined
          const near = listed.some((page) => page.side === "here" && page.to === open)
          const pages = listed.filter((page) => page.side !== "here" || near)
          const head = cn(
            "block px-2 pt-4 pb-1 text-xs font-medium text-ink-quiet",
            slim(thin, "sm:max-lg:h-3 sm:max-lg:overflow-hidden sm:max-lg:p-0 sm:max-lg:text-transparent")
          )
          const headHere = !!p.head && within(path, p.head)
          return (
            <div key={p.key} role="group" aria-label={p.label} className="flex flex-col">
              {p.head ? (
                <Link
                  to={scoped(p.head, product)}
                  aria-current={headHere ? "page" : undefined}
                  className={cn(
                    head,
                    "rounded-lg outline-none hover:text-ink hover:underline focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-ink"
                  )}
                >
                  {p.label}
                </Link>
              ) : (
                <span aria-hidden className={head}>
                  {p.label}
                </span>
              )}
              {pages.map((page) => (
                <NavItem
                  key={page.to}
                  to={scoped(page.to, product)}
                  label={page.label}
                  icon={page.icon}
                  here={open === page.to}
                  count={page.to === "/docs" ? docs : undefined}
                />
              ))}
            </div>
          )
        })}
    </>
  )
}

export function SettingsLink() {
  const { place } = useHere()
  const settings = usePlaces().find((p) => p.key === "settings")
  if (!settings) return null
  return <NavItem to={settings.to} label={settings.label} icon={settings.icon} here={place?.key === "settings"} />
}
