import { Trans } from "@lingui/react/macro"

import { useNow } from "@/hooks/use-now"
import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberRow({ onKeys }: { onKeys: () => void }) {
  const { person } = useSession().me
  const { name, email, availability, avatar_url } = person
  const label = name || email
  const away = availability === "away"
  const now = useNow(60_000)
  const paused = !!person.notifications_paused_until && Date.parse(person.notifications_paused_until) > now
  return (
    <SidebarMenuItem>
      <MenuButton
        side="top"
        className="w-72"
        button={
          <SidebarMenuButton size="lg" aria-label={label}>
            <PersonAvatar name={label} online={!away} away={away} src={avatar_url} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{label}</span>
              <span className="truncate text-xs text-muted-foreground">
                {name && <>{email} · </>}
                {paused ? <Trans>Notifications paused</Trans> : away ? <Trans>Away</Trans> : <Trans>Online</Trans>}
              </span>
            </span>
          </SidebarMenuButton>
        }
      >
        <MemberItems onKeys={onKeys} />
      </MenuButton>
    </SidebarMenuItem>
  )
}
