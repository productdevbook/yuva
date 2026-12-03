import { Trans, useLingui } from "@lingui/react/macro"
import {
  BookTextIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  KeyboardIcon,
  MessageCircleIcon,
  MoreHorizontalIcon,
  SearchIcon,
  SparklesIcon,
  SquarePenIcon,
  XIcon,
} from "lucide-react"
import { useCallback, useState } from "react"
import { Link } from "react-router"

import { useShell } from "@/app/shell"
import { mod } from "@/components/common/ShortcutSheet"
import { useAppNav, type AppItem, type AppProduct } from "@/components/shell/appNav"
import { ShortcutTip } from "@/components/shell/PageHeader"
import { RELEASES_URL, WorkspaceMenu } from "@/components/shell/WorkspaceMenu"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuAction,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar"
import { StartConversation } from "@/features/inbox/ChatList"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const DOCS_URL = "https://useyuva.com/docs"
const FEEDBACK_URL = "https://github.com/productdevbook/yuva/issues/new"

function foldKey(member: string) {
  return `sidebar-folds:${member}`
}

function readFolds(member: string): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(foldKey(member)) ?? "{}")
    return raw && typeof raw === "object" ? raw : {}
  } catch {
    return {}
  }
}

function useFold(key: string, initial: boolean) {
  const member = useSession().membership.member_id
  const [open, setOpen] = useState(() => readFolds(member)[key] ?? initial)
  const set = useCallback(
    (next: boolean) => {
      setOpen(next)
      try {
        localStorage.setItem(foldKey(member), JSON.stringify({ ...readFolds(member), [key]: next }))
      } catch {
        // Storage can be blocked; the fold then lasts until the next load only.
      }
    },
    [member, key]
  )
  return [open, set] as const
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

export function SidebarItem({ item, active, onNavigate }: { item: AppItem; active: boolean; onNavigate?: () => void }) {
  const { t } = useLingui()
  const touch = useMediaQuery("(hover: none), (max-width: 640px)")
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
        className={cn(itemClass, item.onHide && touch && "pe-8")}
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
          <span
            className={cn(
              "ms-auto shrink-0 ps-2 text-caption text-muted-foreground tabular-nums",
              item.onHide && !touch && "group-focus-within/menu-item:invisible group-hover/menu-item:invisible"
            )}
          >
            {item.meta}
          </span>
        )}
      </SidebarMenuButton>
      {item.onHide && touch && (
        <DropdownMenu>
          <SidebarMenuAction
            render={<DropdownMenuTrigger />}
            aria-label={t`More actions`}
            className="text-muted-foreground"
            data-testid={`${item.testId}-more`}
          >
            <MoreHorizontalIcon />
          </SidebarMenuAction>
          <DropdownMenuContent align="end" className="min-w-36">
            <DropdownMenuItem onClick={item.onHide} data-testid={`${item.testId}-hide`}>
              <Trans>Hide</Trans>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {item.onHide && !touch && (
        <SidebarMenuAction
          showOnHover
          onClick={item.onHide}
          aria-label={t`Hide`}
          title={t`Hide`}
          data-testid={`${item.testId}-hide`}
        >
          <XIcon />
        </SidebarMenuAction>
      )}
    </SidebarMenuItem>
  )
}

export function SidebarSection({
  id,
  title,
  defaultOpen = true,
  children,
}: {
  id: string
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useFold(id, defaultOpen)
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<SidebarGroup className="p-0" />}>
      <SidebarGroupLabel
        render={<CollapsibleTrigger />}
        className="group/fold h-7 w-full gap-1 px-2 text-caption font-normal text-muted-foreground hover:text-foreground"
        data-testid={`nav-section-${id}`}
      >
        <span>{title}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 opacity-0 transition-all duration-120 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100",
            !open && "-rotate-90 rtl:rotate-90"
          )}
        />
      </SidebarGroupLabel>
      <CollapsibleContent>
        <SidebarMenu className="gap-px">{children}</SidebarMenu>
      </CollapsibleContent>
    </Collapsible>
  )
}

function ProductItem({
  product,
  active,
  onNavigate,
}: {
  product: AppProduct
  active: string
  onNavigate?: () => void
}) {
  const [open, setOpen] = useFold(`product:${product.id}`, false)
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<SidebarMenuItem />}>
      <SidebarMenuButton render={<CollapsibleTrigger />} className={itemClass} data-testid="nav-product">
        <span
          aria-hidden
          className="size-3.5 shrink-0 rounded-mark-lg bg-muted-foreground"
          style={product.color ? { backgroundColor: product.color } : undefined}
        />
        <span className="min-w-0 truncate">{product.name}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "ms-auto size-3 text-muted-foreground transition-transform duration-120",
            !open && "-rotate-90 rtl:rotate-90"
          )}
        />
      </SidebarMenuButton>
      <CollapsibleContent>
        <SidebarMenuSub className="me-0 gap-px pe-0">
          {product.items.map((item) => (
            <SidebarMenuSubItem key={item.key}>
              <SidebarMenuSubButton
                render={<Link to={item.to} />}
                onClick={() => {
                  item.onSelect?.()
                  onNavigate?.()
                }}
                isActive={active === item.key}
                aria-current={active === item.key ? "page" : undefined}
                className="text-small text-sidebar-foreground data-active:text-foreground"
                data-testid={item.testId}
              >
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <Count n={item.count} />
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  )
}

function IconAction({
  label,
  shortcut,
  onClick,
  testId,
  children,
}: {
  label: string
  shortcut?: string
  onClick: () => void
  testId: string
  children: React.ReactNode
}) {
  return (
    <ShortcutTip label={label} shortcut={shortcut}>
      <Button variant="ghost" size="icon-bar" onClick={onClick} aria-label={label} data-testid={testId}>
        {children}
      </Button>
    </ShortcutTip>
  )
}

function HelpMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLingui()
  const { openShortcuts } = useShell()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-bar" />}
        aria-label={t`Help`}
        title={t`Help`}
        data-testid="nav-help-menu"
      >
        <CircleHelpIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuItem
          onClick={() => {
            onNavigate?.()
            openShortcuts()
          }}
          data-testid="menu-shortcuts"
        >
          <KeyboardIcon />
          <Trans>Keyboard shortcuts</Trans>
          <DropdownMenuShortcut>?</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={DOCS_URL} target="_blank" rel="noreferrer" />} data-testid="menu-docs">
          <BookTextIcon />
          <Trans>Docs</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<a href={RELEASES_URL} target="_blank" rel="noreferrer" />}
          data-testid="menu-whats-new"
        >
          <SparklesIcon />
          <Trans>What's new</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<a href={FEEDBACK_URL} target="_blank" rel="noreferrer" />}
          data-testid="menu-send-feedback"
        >
          <MessageCircleIcon />
          <Trans>Send feedback</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppSidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { t } = useLingui()
  const { openPalette } = useShell()
  const nav = useAppNav()
  const [starting, setStarting] = useState(false)
  return (
    <Sidebar collapsible="none" className={cn("w-sidebar shrink-0 bg-sidebar", className)} data-testid="app-sidebar">
      <SidebarHeader className="flex-row items-center gap-0.5 px-2.5 pt-2.5 pb-1.5">
        <WorkspaceMenu onNavigate={onNavigate} />
        <IconAction
          label={t`Search`}
          shortcut={`${mod} K`}
          onClick={() => {
            onNavigate?.()
            openPalette()
          }}
          testId="nav-search"
        >
          <SearchIcon />
        </IconAction>
        <IconAction label={t`New conversation`} onClick={() => setStarting(true)} testId="nav-new-conversation">
          <SquarePenIcon />
        </IconAction>
      </SidebarHeader>
      <SidebarContent className="gap-3 px-2.5 pt-1 pb-3">
        <nav aria-label={t`Pages`} className="flex flex-col gap-3" data-testid="app-nav">
          <SidebarMenu className="gap-px">
            {nav.personal.map((item) => (
              <SidebarItem key={item.key} item={item} active={nav.active === item.key} onNavigate={onNavigate} />
            ))}
          </SidebarMenu>
          {nav.sections.map((s) => (
            <SidebarSection key={s.key} id={s.key} title={s.title}>
              {s.items.map((item) => (
                <SidebarItem key={item.key} item={item} active={nav.active === item.key} onNavigate={onNavigate} />
              ))}
            </SidebarSection>
          ))}
          {nav.products.length > 0 && (
            <SidebarSection id="products" title={t`Products`}>
              {nav.products.map((p) => (
                <ProductItem key={p.id} product={p} active={nav.active} onNavigate={onNavigate} />
              ))}
            </SidebarSection>
          )}
        </nav>
        <div className="mt-auto flex items-center pt-2">
          <HelpMenu onNavigate={onNavigate} />
        </div>
      </SidebarContent>
      <StartConversation open={starting} onOpenChange={setStarting} />
    </Sidebar>
  )
}
