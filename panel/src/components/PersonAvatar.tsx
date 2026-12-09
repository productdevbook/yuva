import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar"
import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

export function PersonAvatar({
  name,
  online,
  away,
  size,
  src,
}: {
  name: string
  online?: boolean
  away?: boolean
  size?: React.ComponentProps<typeof Avatar>["size"]
  src?: string
}) {
  return (
    <Avatar size={size} aria-hidden>
      <AvatarFallback>{initials(name)}</AvatarFallback>
      {src && (
        <img
          src={src}
          alt=""
          className="absolute inset-0 size-full rounded-full object-cover"
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
      {(online || away) && (
        <AvatarBadge className={cn(online ? "bg-good" : "border border-muted-foreground bg-background")} />
      )}
    </Avatar>
  )
}
