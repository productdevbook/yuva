import { Trans, useLingui } from "@lingui/react/macro"
import { productColor } from "@/components/common/productColor"
import { CircleHelpIcon, LayersIcon, SearchIcon, type LucideIcon } from "lucide-react"
import { lazy, useState } from "react"
import { Link, matchPath, useLocation, type To } from "react-router"

import { useShell } from "@/app/shell"
import { MenuButton } from "@/components/common/MenuButton"
import { mod } from "@/components/common/shortcuts"
import { usePlaces, within } from "@/components/shell/places"
import { WorkspaceMenu } from "@/components/shell/WorkspaceMenu"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { inboxHref } from "@/features/inbox/address"
import { useCounts } from "@/features/inbox/queries"
import { cn } from "@/lib/utils"
import { productOf, useProduct, useProducts } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

const FEW = 5
const loadHelp = () => import("@/components/shell/HelpItems")
const HelpItems = lazy(loadHelp)

type Item = {
  key: string
  label: string
  icon?: LucideIcon
  color?: string
  title?: string
  to: To
  state?: unknown
  onSelect?: () => void
  count?: number
  countLabel?: string
  meta?: string
  testId: string
}

function Count({ n }: { n?: number }) {
  const { i18n } = useLingui()
  if (!n) return null
  return (
    <span className="ms-auto shrink-0 ps-2 text-caption text-muted-foreground tabular-nums">
      {n > 999 ? "999+" : new Intl.NumberFormat(i18n.locale).format(n)}
    </span>
  )
}

const itemClass =
  "h-7 gap-2 rounded-md px-2 text-small font-normal text-sidebar-foreground hover:bg-sidebar-accent data-active:bg-sidebar-accent data-active:font-normal data-active:text-foreground [&_svg]:size-4"

export function SidebarItem({ item, active, onNavigate }: { item: Item; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link to={item.to} state={item.state} />}
        onClick={() => {
          item.onSelect?.()
          onNavigate?.()
        }}
        isActive={active}
        aria-current={active ? "page" : undefined}
        aria-label={item.countLabel}
        title={item.title}
        className={itemClass}
        data-testid={item.testId}
      >
        {Icon && <Icon aria-hidden className="text-muted-foreground" />}
        {!Icon && item.color !== undefined && (
          <span
            aria-hidden
            className="mx-0.5 size-3 shrink-0 rounded-mark bg-muted-foreground"
            style={item.color ? { backgroundColor: item.color } : undefined}
          />
        )}
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <Count n={item.count} />
        {item.meta && (
          <span className="ms-auto shrink-0 ps-2 text-caption text-muted-foreground tabular-nums">{item.meta}</span>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function HelpMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLingui()
  return (
    <MenuButton
      load={loadHelp}
      menu={<HelpItems onNavigate={onNavigate} />}
      variant="ghost"
      size="icon-bar"
      aria-label={t`Help`}
      title={t`Help`}
      data-testid="nav-help-menu"
    >
      <CircleHelpIcon />
    </MenuButton>
  )
}

function useProductHref() {
  const { pathname, search } = useLocation()
  const { current, page } = usePlaces()
  return (id: string) =>
    !current || current.key === "inbox"
      ? inboxHref(within(pathname, "/inbox") ? search : "", { product: id })
      : current.key === "settings" && page?.key !== "team"
        ? `/settings/${id ? `inboxes/${id}` : "products"}`
        : `${page?.to ?? current.to}?product=${id}`
}

function Products({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLingui()
  const products = useProducts() ?? []
  const { current: place } = usePlaces()
  const scope = useProduct().product?.id
  const opened = matchPath("/settings/inboxes/:id/*", useLocation().pathname)?.params.id
  const current = scope ?? (opened && productOf(products, opened)?.id)
  const counts = useCounts(undefined, null).data
  const hrefOf = useProductHref()
  const [all, setAll] = useState(false)
  if (products.length < 2) return null
  const open = new Map(counts?.inboxes.map((c) => [c.id, c.count]))
  const todo = new Map(products.map((p) => [p.id, p.inboxes.reduce((n, i) => n + (open.get(i.id) ?? 0), 0)]))
  const busy = products.filter((p) => todo.get(p.id))
  const quiet = products.filter((p) => !todo.get(p.id))
  const ordered = [...busy, ...quiet]
  const cut = Math.max(busy.length, FEW)
  const shown = all ? ordered : ordered.filter((p, at) => at < cut || p.id === current)
  const inbox = !place || place.key === "inbox" || place.key === "settings"
  return (
    <SidebarGroup className="p-0" data-testid="nav-products">
      <SidebarGroupLabel className="h-7 px-2 text-caption font-normal text-muted-foreground">
        <Trans>Products</Trans>
      </SidebarGroupLabel>
      <SidebarMenu className="gap-px">
        <SidebarItem
          item={{ key: "all", label: t`All products`, icon: LayersIcon, to: hrefOf(""), testId: "nav-product-all" }}
          active={!current}
          onNavigate={onNavigate}
        />
        {shown.map(({ id, inbox: i }) => (
          <SidebarItem
            key={id}
            item={{
              key: id,
              label: i.name,
              color: productColor(i),
              to: inbox || isSupport(i) ? hrefOf(id) : inboxHref("", { product: id }),
              count: todo.get(id),
              testId: "nav-product",
            }}
            active={id === current}
            onNavigate={onNavigate}
          />
        ))}
        {ordered.length > cut && (
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => setAll(!all)}
              aria-expanded={all}
              className={cn(itemClass, "text-muted-foreground")}
              data-testid="nav-products-all"
            >
              {all ? t`Show less` : t`Show all`}
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
      </SidebarMenu>
    </SidebarGroup>
  )
}

export function AppSidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { t } = useLingui()
  const { openPalette } = useShell()
  const { places, current } = usePlaces()
  const todo = useCounts(undefined, null, useProduct().id).data?.all
  return (
    <Sidebar collapsible="none" className={cn("w-sidebar shrink-0 bg-sidebar", className)} data-testid="app-sidebar">
      <SidebarHeader className="flex-row items-center gap-0.5 px-2.5 pt-2.5 pb-1.5">
        <WorkspaceMenu onNavigate={onNavigate} />
        <Button
          variant="ghost"
          size="icon-bar"
          onClick={() => {
            onNavigate?.()
            openPalette()
          }}
          aria-label={t`Search`}
          title={`${t`Search`} (${mod} K)`}
          data-testid="nav-search"
        >
          <SearchIcon />
        </Button>
      </SidebarHeader>
      <SidebarContent className="gap-4 px-2.5 pt-1 pb-3">
        <nav aria-label={t`Pages`} className="flex flex-col gap-4" data-testid="app-nav">
          <SidebarMenu className="gap-px">
            {places.map((p) => (
              <SidebarItem
                key={p.key}
                item={{
                  key: p.key,
                  label: p.label,
                  icon: p.icon,
                  to: p.to,
                  count: p.key === "inbox" ? todo : undefined,
                  testId: `nav-${p.key}`,
                }}
                active={p.key === current?.key}
                onNavigate={onNavigate}
              />
            ))}
          </SidebarMenu>
          <Products onNavigate={onNavigate} />
        </nav>
        <div className="mt-auto flex items-center pt-2">
          <HelpMenu onNavigate={onNavigate} />
        </div>
      </SidebarContent>
    </Sidebar>
  )
}
