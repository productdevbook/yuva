import type { Inbox } from "@/lib/api"
import { productColor } from "@/lib/products"
import { cn } from "@/lib/utils"

const SIZES = {
  xs: "y-s16",
  sm: "",
  md: "y-s32",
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
  return (
    <span
      aria-hidden
      title={inbox?.name}
      className={cn("y-pm", SIZES[size], className)}
      style={{ background: inbox ? productColor(inbox) : "var(--m2)" }}
    >
      {[...(inbox?.name.trim() ?? "")][0]?.toLocaleUpperCase()}
    </span>
  )
}
