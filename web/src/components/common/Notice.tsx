import { cn } from "@/lib/utils"

const tones = {
  info: "bg-surface text-muted-foreground",
  ok: "bg-ok-wash text-foreground",
  warning: "bg-warn-wash text-foreground",
  danger: "bg-bad-wash text-foreground",
}

const sizes = {
  default: "px-3.5 py-3 text-body",
  sm: "px-3.5 py-3 text-small",
  xs: "px-3 py-2 text-caption",
}

export function Notice({
  tone = "info",
  size = "default",
  icon: Icon,
  children,
  className,
  ...props
}: {
  tone?: keyof typeof tones
  size?: keyof typeof sizes
  icon?: React.ComponentType<{ className?: string }>
  children: React.ReactNode
  className?: string
} & Omit<React.ComponentProps<"div">, "children">) {
  return (
    <div className={cn("flex gap-2.5 rounded-xl", sizes[size], tones[tone], className)} {...props}>
      {Icon && (
        <Icon
          className={cn(
            "mt-0.5 size-4 shrink-0",
            tone === "danger" ? "text-bad" : tone === "warning" ? "text-warn" : tone === "ok" ? "text-ok" : "text-faint"
          )}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children}</div>
    </div>
  )
}
