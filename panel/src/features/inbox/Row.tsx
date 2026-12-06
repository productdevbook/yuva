import { useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import { formatDateTime, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export type RowPick = { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }

function RowTime({ at }: { at: string }) {
  const { i18n } = useLingui()
  return (
    <time
      dateTime={at}
      title={formatDateTime(at, i18n.locale)}
      className="shrink-0 text-xs text-muted-foreground tabular-nums"
    >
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
    <div role="listitem" className="group/row relative" data-row-id={id}>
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
          "flex gap-3 rounded-lg p-2.5 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:md:bg-primary/8",
          cursor && "bg-muted"
        )}
      >
        <ProductMark
          inbox={inbox}
          className={cn(
            pick &&
              "group-has-[[data-slot=checkbox]:focus-visible]/row:invisible pointer-fine:group-hover/row:invisible",
            pick?.selecting && "invisible"
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-baseline gap-2">
            <span className={cn("truncate", unread ? "font-semibold" : "font-medium")}>{name}</span>
            {unread && (
              <span role="img" aria-label={t`Unread`} className="size-2 shrink-0 self-center rounded-full bg-primary" />
            )}
            {marks}
            <span className="ml-auto flex shrink-0">{typeof at === "string" ? <RowTime at={at} /> : at}</span>
          </span>
          <span className={cn("line-clamp-2 text-sm", unread ? "text-foreground" : "text-muted-foreground")}>
            {text}
          </span>
          <span className="flex flex-wrap gap-1.5 pt-1 empty:hidden">{trail}</span>
        </span>
      </Link>
      {pick && (
        <div
          className={cn(
            "absolute start-4.5 top-4.5 flex",
            !pick.selecting &&
              "opacity-0 focus-within:opacity-100 pointer-coarse:hidden pointer-fine:group-hover/row:opacity-100"
          )}
        >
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
