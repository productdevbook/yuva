import { Plural, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"
import { Link, useRoute } from "@hamur/adapter-react"

import { MemberRow } from "@/app/MemberRow"
import { setNavSheet, useNavSheet } from "@/app/navSheetState"
import { placeAt, scoped, usePlaces } from "@/app/places"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { ProductMark } from "@/components/ProductMark"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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
  SidebarProvider,
} from "@/components/ui/sidebar"
import { useCounts } from "@/features/inbox/queries"
import { useEnumText } from "@/lib/enums"
import { useProduct, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

function useCloseOnNavigate() {
  const { key } = useRoute()
  const seen = useRef(key)
  useEffect(() => {
    if (seen.current === key) return
    seen.current = key
    setNavSheet(false)
  }, [key])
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

export function NavSheet({ onKeys }: { onKeys: () => void }) {
  const { path: pathname } = useRoute()
  const [shown, show] = useNavSheet()
  const { membership } = useSession()
  const { name, logo_url } = membership.workspace
  const { role } = useEnumText()
  const productCount = useProducts()?.length || membership.inbox_count
  const places = usePlaces()
  const product = useProduct().id
  const total = useCounts(undefined, null).data?.all ?? 0
  const current = placeAt(places, pathname)
  useCloseOnNavigate()
  return (
    <SidebarProvider className="contents">
      <Sheet open={shown} onOpenChange={show}>
        <SheetContent
          side="left"
          className="gap-0 bg-sidebar p-0 text-sidebar-foreground data-[side=left]:w-72 data-[side=left]:sm:max-w-72"
        >
          <SheetHeader className="h-16 flex-row items-center gap-2.5 border-b px-4 py-0 pe-12">
            <WorkspaceMark name={name} logo={logo_url} />
            <span className="flex min-w-0 flex-col">
              <SheetTitle className="truncate font-medium">{name}</SheetTitle>
              <span className="truncate text-xs text-muted-foreground">
                {role[membership.role]} · <Plural value={productCount} one="# product" other="# products" /> ·{" "}
                <Plural value={membership.member_count} one="# person" other="# people" />
              </span>
            </span>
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
              <MemberRow
                onKeys={() => {
                  show(false)
                  onKeys()
                }}
              />
            </SidebarMenu>
          </SidebarFooter>
        </SheetContent>
      </Sheet>
    </SidebarProvider>
  )
}
