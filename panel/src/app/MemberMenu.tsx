import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const MemberItems = lazy(() => import("@/app/MemberItems").then((m) => ({ default: m.MemberItems })))

export function MemberMenu({ onKeys }: { onKeys: () => void }) {
  const { name, email, availability, avatar_url } = useSession().me.person
  const label = name || email
  const avatar = (
    <PersonAvatar name={label} online={availability !== "away"} away={availability === "away"} src={avatar_url} />
  )
  return (
    <MenuButton
      align="end"
      className="w-72"
      button={
        <Button variant="ghost" size="icon" className="rounded-full max-md:size-10" aria-label={label} title={label}>
          {avatar}
        </Button>
      }
    >
      <MemberItems onKeys={onKeys} />
    </MenuButton>
  )
}
