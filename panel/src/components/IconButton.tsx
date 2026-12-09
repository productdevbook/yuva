import { Button } from "@/components/ui/button"
import { useTip } from "@/lib/tip"
import { cn } from "@/lib/utils"

export function IconButton({
  label,
  size = "icon-sm",
  variant = "ghost",
  className,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  const withTip = useTip()
  const button = (
    <Button variant={variant} size={size} aria-label={label} className={cn("max-md:size-10", className)} {...props} />
  )
  return withTip ? withTip(label, button) : button
}
