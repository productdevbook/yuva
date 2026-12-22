import { Trans } from "@lingui/react/macro"

import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { useNow } from "@/hooks/use-now"
import { useEnumText } from "@/lib/enums"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { slim, useSlim } from "@/app/SideMenu"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberMenu({ onKeys, row }: { onKeys: () => void; row?: boolean }) {
  const { me, membership } = useSession()
  const { role } = useEnumText()
  const now = useNow(60_000)
  const { name, email, availability, avatar_url, notifications_paused_until: paused } = me.person
  const label = name || email
  const away = availability === "away"
  const thin = useSlim()
  const avatar = <PersonAvatar name={label} online={!away} away={away} src={avatar_url} />
  return (
    <MenuButton
      align={row ? "start" : "end"}
      side={row ? "top" : "bottom"}
      className="w-72"
      button={
        row ? (
          <button
            type="button"
            aria-label={label}
            title={label}
            className={cn(
              "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-start outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-hover",
              slim(thin, "sm:max-lg:justify-center sm:max-lg:px-1")
            )}
          >
            {avatar}
            <span className={cn("flex min-w-0 flex-col", slim(thin, "sm:max-lg:hidden"))}>
              <b className="truncate leading-[18px] font-semibold">{label}</b>
              <small className="truncate text-xs text-ink-quiet">
                {role[membership.role]} ·{" "}
                {!!paused && Date.parse(paused) > now ? (
                  <Trans>Notifications paused</Trans>
                ) : away ? (
                  <Trans>Away</Trans>
                ) : (
                  <Trans>Online</Trans>
                )}
              </small>
            </span>
          </button>
        ) : (
          <Button variant="ghost" size="icon" className="size-11 rounded-full" aria-label={label} title={label}>
            {avatar}
          </Button>
        )
      }
    >
      <MemberItems onKeys={onKeys} />
    </MenuButton>
  )
}
