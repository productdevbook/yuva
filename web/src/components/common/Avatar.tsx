import { UserRoundIcon } from "lucide-react"

import { initials } from "@/components/common/text"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

const rootClass =
  "@container size-7 items-center justify-center bg-muted font-medium text-muted-foreground after:hidden"
const fallbackClass = "bg-transparent text-avatar font-inherit text-inherit"

export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar aria-hidden className={cn(rootClass, className)}>
      <AvatarFallback className={fallbackClass}>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

const palette = [1, 2, 3, 4, 5, 6].map((n) => `var(--avatar-${n})`)

export function colorFor(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return palette[(h >>> 0) % palette.length]
}

export function ContactAvatar({
  name,
  mark,
  className,
}: {
  id?: string
  name: string
  mark?: string
  className?: string
}) {
  const face = (
    <Avatar aria-hidden className={cn(rootClass, "bg-line font-semibold text-fg2", className)}>
      <AvatarFallback className={fallbackClass}>{initials(name)}</AvatarFallback>
    </Avatar>
  )
  if (mark === undefined) return face
  return (
    <span aria-hidden className="relative inline-flex shrink-0">
      {face}
      <span
        className="absolute -end-0.5 -bottom-0.5 size-2.5 rounded-mark border-2 border-background bg-muted-foreground"
        style={mark ? { backgroundColor: mark } : undefined}
      />
    </span>
  )
}

export function BotAvatar({ name, url, className }: { name: string; url?: string; className?: string }) {
  return (
    <Avatar aria-hidden className={cn(rootClass, className)}>
      {url && <AvatarImage src={url} alt="" referrerPolicy="no-referrer" loading="lazy" />}
      <AvatarFallback className={fallbackClass}>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

export function MemberAvatar({
  name,
  online,
  away,
  className,
  ring = "ring-background",
}: {
  name: string
  online?: boolean
  away?: boolean
  className?: string
  ring?: string
}) {
  const here = online && !away
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar
        aria-hidden
        className={cn(
          rootClass,
          "size-6.5 bg-mate text-white",
          !here && online !== undefined && "opacity-55",
          className
        )}
      >
        <AvatarFallback className={fallbackClass}>{initials(name)}</AvatarFallback>
      </Avatar>
      {online !== undefined && (
        <span
          className={cn(
            "absolute -end-px -bottom-px size-2 rounded-full ring-2",
            ring,
            here ? "bg-success" : "bg-faint"
          )}
        />
      )}
    </span>
  )
}

export function VisitorAvatar({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-faint",
        className
      )}
      data-testid="visitor-avatar"
    >
      <UserRoundIcon className="size-1/2" />
    </span>
  )
}

const initialsSizes = {
  row: "size-6.5 bg-line text-tiny text-fg2",
  meta: "size-5 bg-line text-nano text-fg2",
  message: "size-6 bg-fg2 text-tiny text-background",
  menu: "size-5.5 text-mini text-background",
}

export function InitialsAvatar({
  name,
  size = "row",
  mark,
  tint,
  className,
}: {
  name: string
  size?: keyof typeof initialsSizes
  mark?: string
  tint?: string
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-full font-semibold",
        initialsSizes[size],
        className
      )}
      style={tint ? { backgroundColor: tint } : undefined}
    >
      {initials(name)}
      {mark !== undefined && (
        <span
          className="absolute -end-0.5 -bottom-0.5 size-2.5 rounded-mark border-2 border-background bg-muted-foreground"
          style={mark ? { backgroundColor: mark } : undefined}
        />
      )}
    </span>
  )
}
