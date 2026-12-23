import { Trans } from "@lingui/react/macro"

import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { useNow } from "@/hooks/use-now"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberMenu() {
  const { me } = useSession()
  const now = useNow(60_000)
  const { name, email, availability, avatar_url, notifications_paused_until: paused } = me.person
  const label = name || email
  const away = availability === "away"
  return (
    <MenuButton
      align="start"
      side="top"
      className="w-72"
      button={
        <button type="button" className="y-me y-grow" aria-label={label} title={label}>
          <PersonAvatar name={label} online={!away} away={away} src={avatar_url} />
          <span className="y-col y-grow">
            <b className="y-el">{label}</b>
            <small className="y-el">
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
      }
    >
      <MemberItems />
    </MenuButton>
  )
}
