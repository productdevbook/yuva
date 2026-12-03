import { useEffect, useState } from "react"
import { Outlet, useLocation } from "react-router"

import { isInboxRoot, isSettingsPath, rememberOutside } from "@/app/shell"
import { AppSidebar } from "@/components/shell/AppSidebar"
import { MoreSheet } from "@/components/shell/MoreSheet"
import { ShellBackBar } from "@/components/shell/PhoneBackBar"
import { TabBar } from "@/components/shell/TabBar"
import { SidebarProvider } from "@/components/ui/sidebar"
import { setRailView } from "@/features/inbox/railView"
import { useIsPhone } from "@/hooks/use-media-query"
import { useSession } from "@/lib/session"

function useMentionsView(pathname: string, apart: boolean) {
  useEffect(() => {
    if (pathname === "/mentions") setRailView("mentions")
    else if (pathname === "/assistants") setRailView("assistants")
    else if (isInboxRoot(pathname, apart)) setRailView("conversations")
  }, [pathname, apart])
}

function PhoneFrame() {
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  const settings = isSettingsPath(pathname)
  return (
    <SidebarProvider className="contents">
      <div className="flex h-svh min-h-0 flex-col bg-background" data-frame data-testid="shell">
        {!settings && <ShellBackBar />}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Outlet />
        </div>
        <TabBar onMore={() => setMore(true)} moreOpen={more} />
      </div>
      <MoreSheet open={more} onOpenChange={setMore} />
    </SidebarProvider>
  )
}

const width = { "--sidebar-width": "232px" } as React.CSSProperties

function useRememberOutside(pathname: string, search: string) {
  useEffect(() => {
    if (!isSettingsPath(pathname)) rememberOutside(pathname + search)
  }, [pathname, search])
}

export function AppFrame() {
  const phone = useIsPhone()
  const { pathname, search } = useLocation()
  const { apart } = useSession()
  useMentionsView(pathname, apart)
  useRememberOutside(pathname, search)
  if (phone) return <PhoneFrame />
  if (isSettingsPath(pathname)) return <Outlet />
  return (
    <SidebarProvider className="h-svh min-h-0 overflow-hidden bg-app" style={width} data-frame data-testid="shell">
      <AppSidebar className="sticky top-0 h-svh" />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col py-2 pe-2">
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-clip rounded-lg border border-hairline bg-background"
          data-testid="app-panel"
        >
          <ShellBackBar />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Outlet />
          </div>
        </div>
      </div>
    </SidebarProvider>
  )
}
