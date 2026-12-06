import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar"
import { initials } from "@/lib/format"

export function PersonAvatar({
  name,
  online,
  size,
}: {
  name: string
  online?: boolean
  size?: React.ComponentProps<typeof Avatar>["size"]
}) {
  return (
    <Avatar size={size} aria-hidden>
      <AvatarFallback>{initials(name)}</AvatarFallback>
      {online && <AvatarBadge className="bg-good" />}
    </Avatar>
  )
}
