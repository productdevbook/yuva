import { useLingui } from "@lingui/react/macro"
import { MenuIcon, SettingsIcon } from "lucide-react"
import { useEffect } from "react"
import { Link, useLocation } from "react-router"

import { MemberMenu } from "@/app/MemberMenu"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { useCounts } from "@/features/inbox/queries"
import { useLatest } from "@/hooks/use-latest"
import { useProduct, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

export function useNavSheet() {
  const { isMobile, open, openMobile, setOpen, setOpenMobile } = useSidebar()
  return [isMobile ? openMobile : open, isMobile ? setOpenMobile : setOpen] as const
}

function useCloseOnNavigate() {
  const { key } = useLocation()
  const { setOpen, setOpenMobile } = useSidebar()
  const close = useLatest(() => {
    setOpen(false)
    setOpenMobile(false)
  })
  useEffect(() => close.current(), [key, close])
}

function Badge({ count }: { count: number }) {
  const { t, i18n } = useLingui()
  if (count === 0) return null
  return (
    <SidebarMenuBadge aria-label={t`${count} to do`}>
      {new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(count)}
    </SidebarMenuBadge>
  )
}

function Products() {
  const { t } = useLingui()
  const products = useProducts() ?? []
  const product = useProduct().id
  const counts = useCounts(undefined, null).data
  const open = new Map(counts?.inboxes.map((c) => [c.id, c.count]))
  if (products.length < 2) return null
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t`Products`}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {products.map(({ id, inbox, inboxes }) => (
            <SidebarMenuItem key={id}>
              <SidebarMenuButton
                isActive={product === id}
                render={<Link to={`/products/${id}`} aria-current={product === id ? "true" : undefined} />}
              >
                <ProductMark inbox={inbox} size="sm" />
                <span>{inbox.name}</span>
              </SidebarMenuButton>
              <Badge count={inboxes.reduce((n, i) => n + (open.get(i.id) ?? 0), 0)} />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

export function AppSidebar({ onKeys }: { onKeys: () => void }) {
  const { t } = useLingui()
  const { pathname } = useLocation()
  const [shown, show] = useNavSheet()
  const { name } = useSession().membership.workspace
  const places = usePlaces()
  const product = useProduct().id
  const total = useCounts(undefined, null).data?.all ?? 0
  const current = placeAt(places, pathname)
  const settings = /^\/(settings|team|setup|migrations)(\/|$)/.test(pathname)
  useCloseOnNavigate()
  return (
    <Sheet open={shown} onOpenChange={show}>
      <SheetTrigger
        render={<Button variant="outline" size="icon" aria-label={t`Open the menu`} title={t`Open the menu`} />}
      >
        <MenuIcon />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="gap-0 bg-sidebar p-0 text-sidebar-foreground data-[side=left]:w-72 data-[side=left]:sm:max-w-72"
      >
        <SheetHeader className="h-14 flex-row items-center gap-2 border-b px-4 py-0 pe-12">
          <WorkspaceMark name={name} />
          <SheetTitle className="truncate font-semibold">{name}</SheetTitle>
        </SheetHeader>
        <SidebarContent className="py-2">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {places.map((p) => {
                  const active = current?.key === p.key
                  return (
                    <SidebarMenuItem key={p.key}>
                      <SidebarMenuButton
                        isActive={active}
                        render={<Link to={scoped(p.to, product)} aria-current={active ? "page" : undefined} />}
                      >
                        <p.icon className={active ? "text-primary" : undefined} />
                        <span>{p.label}</span>
                      </SidebarMenuButton>
                      {p.key === "inbox" && <Badge count={total} />}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <Products />
        </SidebarContent>
        <SidebarFooter className="border-t">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={settings}
                render={<Link to="/settings" aria-current={settings ? "page" : undefined} />}
              >
                <SettingsIcon className={settings ? "text-primary" : undefined} />
                <span>{t`Settings`}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <MemberMenu
              row
              onKeys={() => {
                show(false)
                onKeys()
              }}
            />
          </SidebarMenu>
        </SidebarFooter>
      </SheetContent>
    </Sheet>
  )
}
