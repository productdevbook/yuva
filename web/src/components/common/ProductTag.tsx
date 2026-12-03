import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export function useProductTag() {
  const inboxes = useInboxes().data ?? []
  const [filter] = useInboxFilter()
  const byId = new Map(inboxes.map((i) => [i.id, i]))
  return inboxes.length > 1 && !filter ? (id: string) => byId.get(id) : () => undefined
}

export function ProductTag({
  id,
  always,
  name,
  color,
  className,
}: {
  id?: string
  always?: boolean
  name?: string
  color?: string
  className?: string
}) {
  const shown = useProductTag()(id ?? "")
  const any = useInboxes().data?.find((i) => i.id === id)
  const inbox = id ? (always ? any : shown) : undefined
  const label = inbox?.name ?? name
  const tint = inbox ? inbox.branding.color : color
  if (!label) return null
  return (
    <span
      className={cn(
        "inline-flex h-4.5 max-w-32 min-w-0 shrink-0 items-center rounded-sm border border-input px-1.5 text-tiny leading-4 font-medium text-muted-foreground",
        className
      )}
      style={
        tint
          ? {
              color: `color-mix(in oklab, ${tint} 85%, var(--foreground))`,
              borderColor: `color-mix(in srgb, ${tint} 45%, transparent)`,
            }
          : undefined
      }
      data-testid="product-tag"
    >
      <span className="truncate">{label}</span>
    </span>
  )
}
