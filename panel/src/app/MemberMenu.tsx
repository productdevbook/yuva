import { lazy } from "react"

import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { useSession } from "@/lib/session"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberMenu({ onKeys, row }: { onKeys: () => void; row?: boolean }) {
  const { name, email, availability } = useSession().me.person
  const label = name || email
  const avatar = <PersonAvatar name={label} online={availability !== "away"} />
  if (!row)
    return (
      <MenuButton
        align="end"
        className="w-60"
        button={
          <Button variant="ghost" size="icon" className="rounded-full max-sm:size-10" aria-label={label} title={label}>
            {avatar}
          </Button>
        }
      >
        <MemberItems onKeys={onKeys} />
      </MenuButton>
    )
  return (
    <SidebarMenuItem>
      <MenuButton
        side="top"
        className="w-60"
        button={
          <SidebarMenuButton size="lg" aria-label={label}>
            {avatar}
            <span className="truncate">{label}</span>
          </SidebarMenuButton>
        }
      >
        <MemberItems onKeys={onKeys} />
      </MenuButton>
    </SidebarMenuItem>
  )
}
