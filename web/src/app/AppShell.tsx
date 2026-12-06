import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { Outlet, useLocation, useNavigate } from "react-router"

import { ConnectionBanner } from "@/app/ConnectionBanner"
import { ShellContext } from "@/app/shell"
import { Toaster } from "@/components/common"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { inboxHref } from "@/features/inbox/address"
import { useCounts } from "@/features/inbox/queries"
import { useAnalyticsVisible } from "@/features/analytics/properties"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useRegisterPushOnStart } from "@/lib/push"
import { useRealtime } from "@/lib/realtime"
import { useSession } from "@/lib/session"

const Palette = lazy(() => import("@/app/Palette").then((m) => ({ default: m.Palette })))
const ShortcutList = lazy(() => import("@/components/common/ShortcutList"))

const FocusQuestion = lazy(() => import("@/app/FocusQuestion").then((m) => ({ default: m.FocusQuestion })))
const RequiredFieldsHost = lazy(() =>
  import("@/features/fields/RequiredFieldsHost").then((m) => ({ default: m.RequiredFieldsHost }))
)

const places: Record<string, string> = {
  [SHORTCUTS.conversations]: "/inbox",
  [SHORTCUTS.mail]: "/inbox?kind=mail",
  [SHORTCUTS.feedback]: "/inbox?kind=feedback",
  [SHORTCUTS.mentions]: "/inbox?view=mentions",
  [SHORTCUTS.assistants]: "/inbox?view=suggested",
  [SHORTCUTS.contacts]: "/contacts",
  [SHORTCUTS.broadcasts]: "/broadcasts",
  [SHORTCUTS.helpCenter]: "/knowledge",
  [SHORTCUTS.updates]: "/updates",
  [SHORTCUTS.roadmap]: "/board",
  [SHORTCUTS.status]: "/status",
  [SHORTCUTS.docs]: "/docs",
  [SHORTCUTS.analytics]: "/analytics",
  [SHORTCUTS.reports]: "/reports",
  [SHORTCUTS.team]: "/team",
}

function Title() {
  const n = useCounts(undefined, null).data?.all ?? 0
  useEffect(() => {
    document.title = n ? `(${n}) Yuva` : "Yuva"
  }, [n])
  return null
}

export function AppShell() {
  const { workspaceId, membership, canManage } = useSession()
  const navigate = useNavigate()
  const [shortcuts, setShortcuts] = useState(false)
  const [palette, setPalette] = useState(false)
  useRealtime(workspaceId, membership.member_id)
  useRegisterPushOnStart()

  const shell = useMemo(
    () => ({
      openPalette: () => setPalette(true),
      openShortcuts: () => setShortcuts(true),
    }),
    []
  )

  const { pathname, search } = useLocation()
  const analytics = useAnalyticsVisible()
  const { [SHORTCUTS.analytics]: visitors, ...pages } = places
  useHotkeys({
    [SHORTCUTS.help]: () => setShortcuts(true),
    [SHORTCUTS.search]: () => {
      const field = document.querySelector<HTMLInputElement>(
        "[data-testid=inbox-search], [data-testid=contacts-search], [data-testid=subscribers-search]"
      )
      if (field) field.focus()
      else navigate(pathname.startsWith("/inbox/") ? inboxHref(search) : "/inbox", { state: { search: true } })
    },
    ...Object.fromEntries(
      Object.entries(analytics ? { ...pages, [SHORTCUTS.analytics]: visitors } : pages).map(([key, to]) => [
        key,
        () => navigate(to),
      ])
    ),
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === "k") {
        e.preventDefault()
        setPalette((p) => !p)
      } else if (key === ",") {
        e.preventDefault()
        navigate("/settings")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate])

  return (
    <ShellContext.Provider value={shell}>
      <Title />
      <div className="group/shell min-h-svh bg-background">
        <ConnectionBanner className="group-has-data-frame/shell:hidden" />
        <Outlet />
      </div>
      <Suspense fallback={null}>
        {palette && <Palette open onOpenChange={setPalette} />}
        {shortcuts && <ShortcutList open onOpenChange={setShortcuts} />}
      </Suspense>
      <Suspense fallback={null}>
        {canManage && !membership.workspace.focus && <FocusQuestion key={workspaceId} />}
        <RequiredFieldsHost />
      </Suspense>
      <Toaster />
    </ShellContext.Provider>
  )
}
