import { Button } from "@/components/ui/button"
import { useTip } from "@/lib/tip"

export function IconButton({
  label,
  size = "icon-sm",
  variant = "ghost",
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  const withTip = useTip()
  const button = <Button variant={variant} size={size} aria-label={label} {...props} />
  return withTip ? withTip(label, button) : button
}
