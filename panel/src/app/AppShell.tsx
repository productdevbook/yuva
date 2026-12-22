import { Suspense, useEffect, useState, type ReactNode } from "react"
import { Outlet, useHead, useRoute, useRouter } from "@hamur/adapter-react"

import { ConnectionBanner } from "@/app/ConnectionBanner"
import { useIsPhone, usePhoneChrome } from "@/app/frame"
import { toggleNavSheet, useNavSheet } from "@/app/navSheetState"
import { PhoneTop } from "@/app/PhoneTop"
import { Sidebar } from "@/app/Sidebar"
import { scoped, usePlaces, useWorkspacePages } from "@/app/places"
import { TabBar } from "@/app/TabBar"
import { useInboxLink } from "@/features/inbox/address"
import { useCounts } from "@/features/inbox/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useAppBadge } from "@/lib/badge"
import { lazy } from "@/lib/lazy"
import { useProduct } from "@/lib/products"
import { useRegisterPushOnStart } from "@/lib/push"
import { useRealtime } from "@/lib/realtime"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

const NavSheet = lazy(() => import("@/app/NavSheet").then((m) => ({ default: m.NavSheet })))
const CommandMenu = lazy(() => import("@/app/CommandMenu").then((m) => ({ default: m.CommandMenu })))
const ShortcutSheet = lazy(() => import("@/app/ShortcutSheet").then((m) => ({ default: m.ShortcutSheet })))
const RequiredFieldsHost = lazy(() =>
  import("@/features/fields/RequiredFieldsHost").then((m) => ({ default: m.RequiredFieldsHost }))
)

function Title() {
  const n = useCounts(undefined, null).data?.all ?? 0
  useAppBadge(n)
  useHead({ title: n ? `(${n}) Yuva` : "Yuva" })
  return null
}

export function AppShell({ children }: { children?: ReactNode }) {
  const { workspaceId, membership } = useSession()
  const { navigate } = useRouter()
  const product = useProduct().id
  const places = usePlaces()
  const others = useWorkspacePages()
  const inboxLink = useInboxLink()
  const path = useRoute().path
  const inInbox = /^\/inbox(\/|$)/.test(path)
  const phone = useIsPhone()
  const pane = /^\/broadcasts\/designs\/[^/]+$/.test(path) || (inInbox && !phone)
  const [layer, setLayer] = useState<"commands" | "keys" | null>(null)
  const chrome = usePhoneChrome()
  const [sheet] = useNavSheet()
  const [sheetUsed, setSheetUsed] = useState(false)
  if (sheet && !sheetUsed) setSheetUsed(true)
  const header = phone && chrome.header
  const tabBar = phone && chrome.tabBar && !pane
  useRealtime(workspaceId, membership.member_id)
  useEffect(() => {
    const root = document.documentElement.style
    if (tabBar) root.setProperty("--tab-inset", "var(--tab-bar)")
    return () => {
      root.removeProperty("--tab-inset")
    }
  }, [tabBar])
  const opened = /^\/inbox\/([0-9a-f-]{36})$/.exec(path)?.[1]
  useEffect(() => {
    if (opened) void import("@/lib/recent").then((m) => m.rememberConversation(workspaceId, opened))
  }, [opened, workspaceId])
  useRegisterPushOnStart()

  const pages = [...places.flatMap((p) => p.pages), ...others]
  useHotkeys({
    [SHORTCUTS.help]: () => setLayer("keys"),
    ...(inInbox ? {} : { [SHORTCUTS.search]: () => setLayer("commands") }),
    [SHORTCUTS.mail]: () => navigate(inboxLink({ kind: "mail" })),
    [SHORTCUTS.feedback]: () => navigate(inboxLink({ kind: "feedback" })),
    [SHORTCUTS.mentions]: () => navigate(inboxLink({ view: "mentions" })),
    [SHORTCUTS.assistants]: () => navigate(inboxLink({ view: "suggested" })),
    ...Object.fromEntries(
      pages.flatMap((p) => (p.keys ? [[p.keys, () => navigate(scoped(p.to, product))] as const] : []))
    ),
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key === "k") {
        e.preventDefault()
        setLayer((l) => (l === "commands" ? null : "commands"))
      } else if (key === "b") {
        e.preventDefault()
        toggleNavSheet()
      } else if (key === ",") {
        e.preventDefault()
        navigate("/settings")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate])

  return (
    <>
      <Title />
      <div
        className={cn("flex w-full bg-ground", pane ? "h-svh min-h-0" : "min-h-svh")}
        style={{ "--tab-inset": tabBar ? "var(--tab-bar)" : "0px" } as React.CSSProperties}
      >
        <Sidebar onSearch={() => setLayer("commands")} onKeys={() => setLayer("keys")} />
        <div className={cn("flex min-w-0 flex-1 flex-col", pane && "min-h-0")}>
          {header && <PhoneTop onSearch={() => setLayer("commands")} />}
          <main
            className={cn(
              "flex min-w-0 flex-1 flex-col",
              pane && "min-h-0 overflow-hidden",
              tabBar && "pb-(--tab-bar)"
            )}
          >
            <ConnectionBanner />
            <Suspense fallback={null}>{children ?? <Outlet />}</Suspense>
          </main>
        </div>
        {tabBar && <TabBar />}
      </div>
      <Suspense fallback={null}>
        {layer === "commands" && <CommandMenu onClose={() => setLayer(null)} onKeys={() => setLayer("keys")} />}
        {layer === "keys" && <ShortcutSheet onClose={() => setLayer(null)} />}
        {sheetUsed && <NavSheet onKeys={() => setLayer("keys")} />}
        <RequiredFieldsHost />
      </Suspense>
    </>
  )
}
