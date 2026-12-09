import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberRow({ onKeys }: { onKeys: () => void }) {
  const { name, email, availability } = useSession().me.person
  const label = name || email
  return (
    <SidebarMenuItem>
      <MenuButton
        side="top"
        className="w-72"
        button={
          <SidebarMenuButton size="lg" aria-label={label}>
            <PersonAvatar name={label} online={availability !== "away"} />
            <span className="truncate">{label}</span>
          </SidebarMenuButton>
        }
      >
        <MemberItems onKeys={onKeys} />
      </MenuButton>
    </SidebarMenuItem>
  )
}
