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
  nav,
  navOpen = false,
  navBack,
  navLabel,
  empty,
  listEmpty = false,
  first,
  onOpenFirst,
  listClassName,
  size = "default",
  testId,
}: {
  list: React.ReactNode
  detail?: React.ReactNode
  open: boolean
  back: Back
  nav?: React.ReactNode
  navOpen?: boolean
  navBack?: Back
  navLabel?: string
  empty?: React.ReactNode
  listEmpty?: boolean
  first?: string
  onOpenFirst?: (id: string) => void
  listClassName?: string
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
        ) : nav && navOpen ? (
          <>
            {navBack && <PhoneBackBar label={navBack.label} to={navBack.to} onClick={navBack.onClick} />}
            <nav
              aria-label={navLabel}
              className="pb-page flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
              data-testid="nav-pane"
            >
              {nav}
            </nav>
          </>
        ) : (
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col",
              size === "queue" ? "relative overflow-hidden" : "pb-page overflow-y-auto"
            )}
          >
            {list}
          </div>
        )}
      </div>
    )
  return (
    <div className="flex min-h-0 min-w-0 flex-1" data-testid={testId}>
      {nav && (
        <NavPane label={navLabel} open={navOpen}>
          {nav}
        </NavPane>
      )}
      <div
        className={cn(
          "flex flex-col border-e border-hairline",
          size === "queue"
            ? "relative max-w-queue-max min-w-0 shrink grow basis-queue overflow-hidden"
            : "pb-page w-list shrink-0 overflow-y-auto max-lg:w-list-narrow",
          listClassName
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

export function NavPane({ label, open, children }: { label?: string; open?: boolean; children: React.ReactNode }) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "pb-page flex w-nav shrink-0 flex-col overflow-y-auto border-e border-hairline",
        !open && "max-wide:hidden"
      )}
      data-testid="nav-pane"
    >
      {children}
    </nav>
  )
}
