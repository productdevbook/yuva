import { ChevronDownIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useSession } from "@/lib/session"

const WorkspaceItems = lazy(() => import("@/app/WorkspaceItems").then((m) => ({ default: m.WorkspaceItems })))

export function WorkspaceMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
    >
      {[...name.trim()][0]?.toLocaleUpperCase()}
    </span>
  )
}

export function WorkspaceMenu() {
  const { membership } = useSession()
  const { name } = membership.workspace
  const face = (
    <>
      <WorkspaceMark name={name} />
      <span className="max-w-32 truncate font-semibold sm:max-w-40">{name}</span>
    </>
  )
  const look = "h-9 gap-2 px-1.5"
  return (
    <MenuButton
      align="start"
      className="w-60"
      button={
        <Button variant="ghost" className={look} aria-label={name}>
          {face}
          <ChevronDownIcon className="text-muted-foreground max-sm:hidden" />
        </Button>
      }
    >
      <WorkspaceItems />
    </MenuButton>
  )
}
