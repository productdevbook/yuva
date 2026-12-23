import { useLingui } from "@lingui/react/macro"
import { Link, useRoute } from "@hamur/adapter-react"

import { pageAt, placeAt, scoped, usePlaces, within, type Place } from "@/app/places"
import { useDocsSites } from "@/features/docs/queries"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"
import { cn } from "@/lib/utils"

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
  const shown = new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count ?? 0)
  return (
    <Link to={to} title={label} aria-current={here ? "page" : undefined} className={cn("y-nl", here && "y-on")}>
      {Icon && <Icon aria-hidden className="y-i" size={16} />}
      <span className="y-lbl y-el">{label}</span>
      {!!count && count > 0 && <em aria-label={t`${i18n.number(count)} waiting`}>{shown}</em>}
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
          const headHere = !!p.head && within(path, p.head)
          return (
            <div key={p.key} role="group" aria-label={p.label}>
              {p.head ? (
                <Link
                  to={scoped(p.head, product)}
                  aria-current={headHere ? "page" : undefined}
                  className="y-gh hover:underline"
                >
                  {p.label}
                </Link>
              ) : (
                <span aria-hidden className="y-gh">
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
