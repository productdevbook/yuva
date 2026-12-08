import type { Inbox } from "@/lib/api"
import { productColor } from "@/lib/products"
import { cn } from "@/lib/utils"

const SIZES = {
  xs: "size-4 rounded-sm text-[10px]",
  sm: "size-5 rounded-sm text-[11px]",
  md: "size-8 rounded-lg text-sm",
  lg: "size-12 rounded-xl text-xl",
}

export function ProductMark({
  inbox,
  size = "md",
  className,
}: {
  inbox?: Inbox
  size?: keyof typeof SIZES
  className?: string
}) {
  const color = inbox ? productColor(inbox) : "var(--muted-foreground)"
  return (
    <span
      aria-hidden
      title={inbox?.name}
      className={cn("grid shrink-0 place-items-center font-medium", SIZES[size], className)}
      style={{
        background: `color-mix(in oklab, ${color} 20%, var(--background))`,
        color: `color-mix(in oklab, ${color} 60%, var(--foreground))`,
      }}
    >
      {[...(inbox?.name.trim() ?? "")][0]?.toLocaleUpperCase()}
    </span>
  )
}
