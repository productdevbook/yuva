import { lazy, Suspense, useState } from "react"
import { matchPath, Outlet, useLocation } from "react-router"

import { ConnectionBanner } from "@/app/ConnectionBanner"
import { AppSidebar } from "@/components/shell/AppSidebar"
import { ShellBackBar } from "@/components/shell/PhoneBackBar"
import { TabBar } from "@/components/shell/TabBar"
import { SidebarProvider } from "@/components/ui/sidebar"
import { useIsPhone } from "@/hooks/use-media-query"

const MoreSheet = lazy(() => import("@/components/shell/MoreSheet").then((m) => ({ default: m.MoreSheet })))

function PhoneFrame() {
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  return (
    <SidebarProvider className="contents">
      <div className="flex h-svh min-h-0 flex-col bg-background" data-frame data-testid="shell">
        <ConnectionBanner />
        <ShellBackBar />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </div>
        {!matchPath("/inbox/:id", pathname) && <TabBar onMore={() => setMore(true)} moreOpen={more} />}
      </div>
      {more && (
        <Suspense fallback={null}>
          <MoreSheet open onOpenChange={setMore} />
        </Suspense>
      )}
    </SidebarProvider>
  )
}

const width = { "--sidebar-width": "232px" } as React.CSSProperties

export function AppFrame() {
  const phone = useIsPhone()
  if (phone) return <PhoneFrame />
  return (
    <SidebarProvider
      className="h-svh min-h-0 overflow-hidden bg-background"
      style={width}
      data-frame
      data-testid="shell"
    >
      <AppSidebar className="sticky top-0 h-svh border-e border-hairline" />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="app-panel">
        <ConnectionBanner />
        <ShellBackBar />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </SidebarProvider>
  )
}
