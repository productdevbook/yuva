import { useEffect } from "react"
import { type To } from "react-router"

import { PhoneBackBar } from "@/components/shell/PhoneBackBar"
import { useIsPhone } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

type Back = { label: string; to?: To; onClick?: () => void }

export function ListDetail({
  list,
  detail,
  open,
  back,
  empty,
  listEmpty = false,
  first,
  onOpenFirst,
  size = "default",
  testId,
}: {
  list: React.ReactNode
  detail?: React.ReactNode
  open: boolean
  back: Back
  empty?: React.ReactNode
  listEmpty?: boolean
  first?: string
  onOpenFirst?: (id: string) => void
  size?: "default" | "queue"
  testId?: string
}) {
  const phone = useIsPhone()
  const opening = !phone && !open && onOpenFirst ? first : undefined
  useEffect(() => {
    if (opening) onOpenFirst?.(opening)
  }, [opening, onOpenFirst])
  if (phone)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid={testId}>
        {open ? (
          <>
            <PhoneBackBar label={back.label} to={back.to} onClick={back.onClick} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{detail}</div>
          </>
        ) : (
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col",
              size === "queue" ? "relative overflow-hidden" : "pb-page-end overflow-y-auto"
            )}
          >
            {list}
          </div>
        )}
      </div>
    )
  return (
    <div className="flex min-h-0 min-w-0 flex-1" data-testid={testId}>
      <div
        className={cn(
          "flex flex-col border-e border-hairline",
          size === "queue"
            ? "relative max-w-queue-max min-w-0 shrink grow basis-queue overflow-hidden"
            : "pb-page-end w-list shrink-0 overflow-y-auto max-lg:w-list-narrow"
        )}
        data-testid="list-pane"
      >
        {list}
      </div>
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-col",
          size === "queue" ? "relative shrink grow basis-preview" : "flex-1"
        )}
        data-testid="detail-pane"
      >
        {open ? detail : listEmpty || opening ? null : empty}
      </div>
    </div>
  )
}
