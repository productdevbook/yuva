import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/common/MenuButton"
import { statusClass, WorkspaceMark } from "@/components/shell/workspaceMark"
import { useRealtimeStatus } from "@/lib/realtime"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const load = () => import("@/components/shell/WorkspaceItems")
const WorkspaceItems = lazy(() => load().then((m) => ({ default: m.WorkspaceItems })))

export function WorkspaceMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLingui()
  const { me, membership } = useSession()
  const live = useRealtimeStatus() === "live"
  const availability = me.person.availability
  const workspace = membership.workspace.name
  const name = workspace
  const person = me.person.name || me.person.email
  const statusText = availability === "away" ? t`Away` : live ? t`Available` : t`Offline`
  return (
    <MenuButton
      bare
      load={load}
      menu={<WorkspaceItems onNavigate={onNavigate} />}
      className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-small font-medium text-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-sidebar-accent"
      aria-label={t`Workspace: ${name}`}
      title={`${person} · ${statusText}`}
      data-testid="page-workspace"
    >
      <span className="relative shrink-0">
        <WorkspaceMark name={workspace} />
        <span
          className={cn(
            "absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-sidebar",
            statusClass(availability, live)
          )}
          data-testid="availability-dot"
          data-availability={availability}
        />
      </span>
      <span className="min-w-0 truncate" data-testid="header-workspace">
        {workspace}
      </span>
      <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </MenuButton>
  )
}
