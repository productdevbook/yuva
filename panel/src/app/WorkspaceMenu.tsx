import { ChevronDownIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const WorkspaceItems = lazy(() => import("@/app/WorkspaceItems").then((m) => ({ default: m.WorkspaceItems })))

export function WorkspaceMark({ name, logo, className }: { name: string; logo?: string; className?: string }) {
  if (logo) return <img src={logo} alt="" className={cn("size-7 shrink-0 rounded-lg object-cover", className)} />
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-lg bg-[#1f4e96] text-sm font-semibold text-white",
        className
      )}
    >
      {[...name.trim()][0]?.toLocaleUpperCase()}
    </span>
  )
}

export function WorkspaceMenu({ compact }: { compact?: boolean }) {
  const { membership } = useSession()
  const { name, logo_url } = membership.workspace
  const product = useProduct().id
  const face = (
    <>
      <WorkspaceMark name={name} logo={logo_url} />
      {!compact && <span className={cn("max-w-32 truncate sm:max-w-40", !product && "font-medium")}>{name}</span>}
    </>
  )
  const look = compact ? "size-10 p-0" : "h-9 gap-2 px-1.5"
  return (
    <MenuButton
      align="start"
      className="w-72"
      button={
        <Button variant="ghost" className={look} aria-label={name}>
          {face}
          {!compact && <ChevronDownIcon className="size-3! text-muted-foreground max-sm:hidden" />}
        </Button>
      }
    >
      <WorkspaceItems />
    </MenuButton>
  )
}
