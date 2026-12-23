import { MailIcon } from "lucide-react"
import { useLayoutEffect, useState } from "react"

import { MailFrame } from "@/components/mail/MailFrame"
import { Skeleton } from "@/components/ui/skeleton"
import { useDesign, useRender } from "@/features/designs/designQueries"
import { useNear } from "@/hooks/use-near"
import { cn } from "@/lib/utils"

export function DesignThumb({
  id,
  inboxId,
  title,
  className,
}: {
  id: string
  inboxId?: string
  title: string
  className?: string
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const near = useNear(box, true, "300px")
  const design = useDesign(near ? id : "")
  const document = design.data?.document
  const render = useRender(document ? { document, inbox_id: inboxId } : null)
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    if (!box) return
    const ro = new ResizeObserver(() => setRoom(box.clientWidth))
    ro.observe(box)
    return () => ro.disconnect()
  }, [box])
  const width = document?.theme.width ?? 600
  const failed = !!design.error || !!render.error
  return (
    <div
      ref={setBox}
      className={cn("relative aspect-3/4 w-full overflow-hidden rounded-lg border bg-muted", className)}
    >
      {render.data?.html && room > 0 ? (
        <div
          inert
          aria-hidden
          className="pointer-events-none origin-top-left"
          style={{ transform: `scale(${room / width})` }}
        >
          <MailFrame html={render.data.html} width={width} title={title} />
        </div>
      ) : failed ? (
        <span className="grid size-full place-items-center text-muted-foreground">
          <MailIcon className="size-8" />
        </span>
      ) : (
        <Skeleton className="size-full rounded-none" />
      )}
    </div>
  )
}
