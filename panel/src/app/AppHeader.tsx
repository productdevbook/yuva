import { useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"
import { useLocation } from "react-router"

import { AppSidebar } from "@/app/AppSidebar"
import { BellLink } from "@/app/BellLink"
import { MemberMenu } from "@/app/MemberMenu"
import { NewMenu } from "@/app/NewMenu"
import { useHeaderHeight, useIsPhone } from "@/app/frame"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { usePlacePage } from "@/app/PlaceTabs"
import { ProductMenu } from "@/app/ProductMenu"
import { WorkspaceMenu } from "@/app/WorkspaceMenu"
import { IconButton } from "@/components/IconButton"
import { UnderlineNav, type NavItem } from "@/components/UnderlineNav"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"
import { useMinute } from "@/lib/sla"

function PlaceBar() {
  const { t, i18n } = useLingui()
  const { pathname } = useLocation()
  const places = usePlaces()
  const { id } = useProduct()
  const count = useCounts(undefined, null).data?.all ?? 0
  const current = pathname.startsWith("/products/") ? "overview" : (placeAt(places, pathname)?.key ?? null)
  const items: NavItem[] = places.map((p) => ({
    key: p.key,
    to: p.key === "overview" && id ? `/products/${id}` : scoped(p.to, id),
    label: p.label,
    icon: p.icon,
    count:
      p.key === "inbox" && count > 0 && !id
        ? new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count)
        : undefined,
  }))
  return (
    <UnderlineNav label={t`Places`} items={items} current={current} keep={["inbox"]} className="-mb-px px-2 md:px-4" />
  )
}

function PhoneTitle() {
  const { t, i18n } = useLingui()
  const { place } = usePlacePage()
  const { product } = useProduct()
  const { pathname } = useLocation()
  const workspace = useSession().membership.workspace.name
  const now = useMinute()
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric", month: "short" }).format(now)
  const title = pathname.startsWith("/products/") && product ? product.inbox.name : (place?.label ?? t`Overview`)
  return (
    <div className="flex min-w-0 flex-1 flex-col leading-tight">
      <span className="truncate text-base font-semibold" dir="auto">
        {title}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {workspace} · {day}
      </span>
    </div>
  )
}

export function AppHeader({ onSearch, onKeys }: { onSearch: () => void; onKeys: () => void }) {
  const { t } = useLingui()
  const phone = useIsPhone()
  const search = t`Search or jump to…`
  const stick = useHeaderHeight()
  if (phone)
    return (
      <header ref={stick} className="sticky top-0 z-30 shrink-0 border-b bg-sidebar pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center gap-2 ps-3 pe-2">
          <AppSidebar onKeys={onKeys} className="hidden" />
          <WorkspaceMenu compact />
          <PhoneTitle />
          <IconButton label={search} size="icon" className="size-10" onClick={onSearch}>
            <SearchIcon className="size-5" />
          </IconButton>
          <NewMenu compact />
          <MemberMenu onKeys={onKeys} />
        </div>
      </header>
    )
  return (
    <header ref={stick} className="sticky top-0 z-30 shrink-0 border-b bg-sidebar">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2 max-md:[&_:is(a,button)]:min-h-10 max-md:[&_:is(a,button)]:min-w-10">
        <div className="flex min-w-0 items-center gap-1">
          <AppSidebar onKeys={onKeys} />
          <WorkspaceMenu />
          <span className="flex min-w-0 items-center gap-0.5">
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
            <ProductMenu />
          </span>
        </div>
        <div className="flex min-w-0 flex-1 justify-end">
          <Button
            variant="outline"
            onClick={onSearch}
            className="w-full max-w-[340px] justify-start gap-2 px-2 text-muted-foreground max-md:hidden"
          >
            <SearchIcon />
            <span className="truncate font-normal">{search}</span>
            <kbd className="ms-auto rounded-sm border px-1 font-sans text-xs font-normal">{mod} K</kbd>
          </Button>
          <IconButton label={search} size="icon" variant="outline" onClick={onSearch} className="md:hidden">
            <SearchIcon />
          </IconButton>
        </div>
        <div className="flex items-center gap-2">
          <NewMenu />
          <BellLink />
          <MemberMenu onKeys={onKeys} />
        </div>
      </div>
      <PlaceBar />
    </header>
  )
}
