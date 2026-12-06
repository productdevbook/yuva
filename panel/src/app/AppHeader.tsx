import { useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"
import { useLocation } from "react-router"

import { AppSidebar } from "@/app/AppSidebar"
import { BellLink } from "@/app/BellLink"
import { MemberMenu } from "@/app/MemberMenu"
import { NewMenu } from "@/app/NewMenu"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { ProductMenu } from "@/app/ProductMenu"
import { WorkspaceMenu } from "@/app/WorkspaceMenu"
import { IconButton } from "@/components/IconButton"
import { UnderlineNav, type NavItem } from "@/components/UnderlineNav"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { useCounts } from "@/features/inbox/queries"
import { useProduct } from "@/lib/products"
import { mod } from "@/lib/shortcuts"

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

export function AppHeader({ onSearch, onKeys }: { onSearch: () => void; onKeys: () => void }) {
  const { t } = useLingui()
  const search = t`Search or jump to…`
  return (
    <header className="shrink-0 border-b bg-sidebar">
      <div className="flex h-14 items-center gap-2 px-4">
        <div className="flex min-w-0 items-center gap-1.5 md:flex-1">
          <AppSidebar onKeys={onKeys} />
          <WorkspaceMenu />
          <span className="flex min-w-0 items-center gap-0.5 max-sm:hidden">
            <span aria-hidden className="text-muted-foreground">
              /
            </span>
            <ProductMenu />
          </span>
        </div>
        <div className="flex min-w-0 flex-1 justify-end md:justify-center">
          <Button
            variant="outline"
            onClick={onSearch}
            className="w-full max-w-sm justify-start text-muted-foreground max-md:hidden"
          >
            <SearchIcon data-icon="inline-start" />
            <span className="truncate font-normal">{search}</span>
            <KbdGroup className="ms-auto">
              <Kbd>{mod}</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </Button>
          <IconButton label={search} size="icon" onClick={onSearch} className="md:hidden">
            <SearchIcon />
          </IconButton>
        </div>
        <div className="flex items-center justify-end gap-1 md:flex-1">
          <span className="flex max-sm:hidden">
            <NewMenu />
          </span>
          <BellLink />
          <MemberMenu onKeys={onKeys} />
        </div>
      </div>
      <PlaceBar />
    </header>
  )
}
