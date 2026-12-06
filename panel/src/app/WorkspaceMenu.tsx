import { ChevronDownIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const WorkspaceItems = lazy(() => import("@/app/WorkspaceItems").then((m) => ({ default: m.WorkspaceItems })))

export function WorkspaceMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
    >
      {[...name.trim()][0]?.toLocaleUpperCase()}
    </span>
  )
}

export function WorkspaceMenu() {
  const { membership } = useSession()
  const { name } = membership.workspace
  const product = useProduct().id
  const face = (
    <>
      <WorkspaceMark name={name} />
      <span className={cn("max-w-32 truncate sm:max-w-40", !product && "font-semibold")}>{name}</span>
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
          <ChevronDownIcon className="size-3! text-muted-foreground max-sm:hidden" />
        </Button>
      }
    >
      <WorkspaceItems />
    </MenuButton>
  )
}
