import { useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { Checkbox } from "@/components/ui/checkbox"
import { formatDateTime, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export type RowPick = { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }

function RowTime({ at }: { at: string }) {
  const { i18n } = useLingui()
  return (
    <time dateTime={at} title={formatDateTime(at, i18n.locale)} className="tabular-nums">
      {formatShort(at, i18n.locale)}
    </time>
  )
}

export function Row({
  id,
  to,
  inboxId,
  name,
  at,
  text,
  meta,
  marks,
  trail,
  unread,
  current,
  cursor,
  pick,
  onOpen,
}: {
  id: string
  to: string
  inboxId: string
  name: string
  at: string | React.ReactElement
  text?: React.ReactNode
  meta?: React.ReactNode
  marks?: React.ReactNode
  trail?: React.ReactNode
  unread?: boolean
  current?: boolean
  cursor?: boolean
  pick?: RowPick
  onOpen?: () => void
}) {
  const { t } = useLingui()
  const inboxes = useInboxes().data
  const inbox = productOf(useProducts(), inboxId)?.inbox ?? inboxes?.find((i) => i.id === inboxId)
  return (
    <div role="listitem" className="group/row relative border-t first:border-t-0" data-row-id={id}>
      <Link
        to={to}
        aria-current={current ? "true" : undefined}
        onClick={(e) => {
          if (pick && (pick.selecting || e.shiftKey)) {
            e.preventDefault()
            pick.onToggle(e.shiftKey)
          } else onOpen?.()
        }}
        className={cn(
          "flex items-start gap-2.5 py-2.5 pe-4 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          pick ? "ps-11" : "ps-4",
          cursor && "bg-muted/70"
        )}
      >
        <span
          role={unread ? "img" : undefined}
          aria-label={unread ? t`Unread` : undefined}
          className={cn("mt-2 size-2 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 truncate font-medium">{text}</span>
            {marks}
            {trail}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span className="truncate">{name}</span>
            {inbox && <span aria-hidden>·</span>}
            {inbox && <span className="truncate">{inbox.name}</span>}
            {meta}
            <span aria-hidden>·</span>
            {typeof at === "string" ? <RowTime at={at} /> : at}
          </span>
        </span>
      </Link>
      {pick && (
        <div className="absolute start-4 top-3 flex">
          <Checkbox
            checked={pick.checked}
            aria-label={t`Select ${name}`}
            onCheckedChange={(_, { event }) => pick.onToggle(event instanceof MouseEvent && event.shiftKey)}
          />
        </div>
      )}
    </div>
  )
}
