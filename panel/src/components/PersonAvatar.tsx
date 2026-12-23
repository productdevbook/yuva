import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

const SIZES = { sm: "y-s24", default: "", lg: "y-s40" }
const TONES = ["", "y-t1", "y-t2", "y-t3"]

function tone(name: string) {
  let n = 0
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0
  return TONES[n % TONES.length]
}

export function PersonAvatar({
  name,
  online,
  away,
  size = "default",
  src,
  className,
}: {
  name: string
  online?: boolean
  away?: boolean
  size?: keyof typeof SIZES
  src?: string
  className?: string
}) {
  return (
    <span aria-hidden className={cn("y-av", SIZES[size], tone(name), className)}>
      {initials(name)}
      {src && (
        <img
          src={src}
          alt=""
          className="absolute inset-0 size-full rounded-full object-cover"
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
      {(online || away) && <span className="y-dot" style={away ? { background: "var(--c2)" } : undefined} />}
    </span>
  )
}
