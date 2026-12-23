import { cn } from "@/lib/utils"

export function Toggle({
  label,
  checked,
  disabled,
  className,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  className?: string
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cn("y-sw2 disabled:cursor-not-allowed disabled:opacity-50", className)}
      onClick={() => onChange(!checked)}
    />
  )
}
