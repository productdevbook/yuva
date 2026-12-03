import { ArrowLeftIcon } from "lucide-react"
import { createContext, useContext, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate, type To } from "react-router"

import { ListDetail } from "@/components/common/ListDetail"
import { ListRow } from "@/components/common/ListRow"
import { TopSlotProvider } from "@/components/common/PageParts"
import { useScrollFadeY } from "@/components/common/useScrollFade"
import { PageHeader } from "@/components/shell/PageHeader"
import { ShellBackBar } from "@/components/shell/PhoneBackBar"
import { SidebarItem } from "@/components/shell/AppSidebar"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarProvider,
} from "@/components/ui/sidebar"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

type SettingsNavItem = {
  key: string
  label: string
  to: To
  count?: number
  hot?: boolean
  current?: boolean
  ariaLabel?: string
  testId: string
}

export type SettingsNavGroup = { key: string; title?: string; items: SettingsNavItem[] }

type Back = { label: string; to?: To; onClick?: () => void }

const width = { "--sidebar-width": "232px" } as React.CSSProperties

type Slots = { header: HTMLElement | null; actions: (el: HTMLElement | null) => void }

const SlotContext = createContext<Slots | null>(null)

export function SettingsHeader({
  title,
  description,
  back,
  actions,
  tabs,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  back?: { label: string; to: string }
  actions?: React.ReactNode
  tabs?: React.ReactNode
  children?: React.ReactNode
}) {
  const slots = useContext(SlotContext)
  const navigate = useNavigate()
  useHotkeys({ Escape: () => back && navigate(back.to) }, !!back)
  const header = (
    <PageHeader
      back={back && { label: back.label, to: back.to, testId: "settings-back" }}
      crumbs={back ? [{ label: back.label, to: back.to }, { label: title }] : undefined}
      title={back ? undefined : title}
      actions={
        <>
          {actions}
          <span ref={slots?.actions} className="flex items-center gap-1 empty:hidden" />
        </>
      }
      testId="settings-header"
    />
  )
  return (
    <>
      {slots?.header ? createPortal(header, slots.header) : !slots && header}
      {(description || tabs || children) && (
        <div data-page-header className="flex min-w-0 flex-col gap-3">
          {description && <div className="m-0 text-small text-muted-foreground">{description}</div>}
          {tabs}
          {children}
        </div>
      )}
    </>
  )
}

function Count({ n, hot }: { n?: number; hot?: boolean }) {
  if (!n) return null
  return <span className={cn("tabular-nums", hot && "font-medium text-brand")}>{n > 999 ? "999+" : n}</span>
}

function PhoneNav({ label, groups }: { label: string; groups: SettingsNavGroup[] }) {
  return (
    <nav aria-label={label} className="pb-page flex min-w-0 flex-col" data-testid="settings-nav">
      {groups.map((g) => (
        <section key={g.key} className="flex flex-col" aria-label={g.title}>
          {g.title && <h2 className="m-0 px-3 pt-4 pb-1 text-caption font-normal text-muted-foreground">{g.title}</h2>}
          <ul className="m-0 flex list-none flex-col border-t border-hairline p-0">
            {g.items.map((item) => (
              <ListRow
                key={item.key}
                to={item.to}
                current={item.current}
                label={item.ariaLabel}
                title={<span className="font-normal">{item.label}</span>}
                meta={<Count n={item.count} hot={item.hot} />}
                testId={item.testId}
              />
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}

export function SettingsShell({
  label,
  groups,
  back,
  open,
  detailBack,
  wide,
  testId = "settings-shell",
  children,
}: {
  label: string
  groups: SettingsNavGroup[]
  back: { label: string; to: To }
  open: boolean
  detailBack: Back
  wide?: boolean
  testId?: string
  children: React.ReactNode
}) {
  const phone = useIsPhone()
  const navFade = useScrollFadeY<HTMLDivElement>()
  const navEl = navFade.ref
  useEffect(() => {
    const box = navEl.current
    const item = box?.querySelector<HTMLElement>("[aria-current=page]")
    if (!box || !item) return
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top
    box.scrollBy({ top: top - (box.clientHeight - item.offsetHeight) / 2 })
  }, [navEl, phone])
  const [header, setHeader] = useState<HTMLElement | null>(null)
  const [actions, setActions] = useState<HTMLElement | null>(null)
  const slot = <div ref={setHeader} className="contents" data-testid="settings-header-slot" />
  const column = (
    <div
      className={cn(
        "mx-auto flex w-full min-w-0 flex-col gap-6 pb-page px-6 pt-8 phone:px-4 phone:pt-4",
        wide ? "max-w-settings-wide" : "max-w-form"
      )}
      data-testid="settings-column"
    >
      <SlotContext.Provider value={{ header, actions: setActions }}>
        <TopSlotProvider value={actions}>{children}</TopSlotProvider>
      </SlotContext.Provider>
    </div>
  )
  if (phone)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
        {!open && <PageHeader title={label} />}
        <ListDetail
          open={open}
          back={detailBack}
          list={<PhoneNav label={label} groups={groups} />}
          detail={
            <>
              {slot}
              {column}
            </>
          }
        />
      </div>
    )
  return (
    <SidebarProvider className="h-svh min-h-0 overflow-hidden bg-app" style={width} data-frame data-testid={testId}>
      <Sidebar collapsible="none" className="w-sidebar shrink-0 bg-sidebar" data-testid="settings-sidebar">
        <SidebarHeader className="px-2.5 pt-2.5 pb-1.5">
          <Button
            variant="ghost"
            size="bar"
            render={<Link to={back.to} />}
            className="justify-start gap-1.5 px-2"
            data-testid="settings-leave"
          >
            <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
            {back.label}
          </Button>
        </SidebarHeader>
        <SidebarContent {...navFade} className="overscroll-contain px-2.5 pt-1 pb-3 [scrollbar-width:thin]">
          <nav aria-label={label} className="flex flex-col gap-1" data-testid="settings-nav">
            {groups.map((g) => (
              <SidebarGroup key={g.key} className="p-0" role="group" aria-label={g.title}>
                {g.title && (
                  <SidebarGroupLabel className="h-7 px-2 text-caption font-normal text-muted-foreground">
                    {g.title}
                  </SidebarGroupLabel>
                )}
                <SidebarMenu className="gap-px">
                  {g.items.map((item) => (
                    <SidebarItem
                      key={item.key}
                      item={{ ...item, countLabel: item.ariaLabel }}
                      active={!!item.current}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </nav>
        </SidebarContent>
      </Sidebar>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col py-2 pe-2">
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-clip rounded-lg border border-hairline bg-background"
          data-testid="app-panel"
        >
          <ShellBackBar />
          {slot}
          <main aria-label={label} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {column}
          </main>
        </div>
      </div>
    </SidebarProvider>
  )
}
