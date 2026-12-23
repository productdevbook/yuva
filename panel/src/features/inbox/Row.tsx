import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import { useDensity } from "@/lib/density"
import { formatDateTime, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export type RowPick = { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }

export function RowTime({ at }: { at: string }) {
  const { i18n } = useLingui()
  return (
    <time
      dateTime={at}
      title={formatDateTime(at, i18n.locale)}
      className="shrink-0 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {formatShort(at, i18n.locale)}
    </time>
  )
}

export function MessageCount({ n }: { n: number }) {
  const { t } = useLingui()
  if (!(n >= 2)) return null
  return (
    <span
      title={t`${n} messages`}
      aria-label={t`${n} messages`}
      className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-muted px-1 text-[11px] font-medium text-muted-foreground tabular-nums"
    >
      {n}
    </span>
  )
}

export function RowNumber({ n }: { n: number }) {
  return <span className="shrink-0 tabular-nums">#{n}</span>
}

export function Dot() {
  return (
    <span aria-hidden className="shrink-0">
      ·
    </span>
  )
}

export function useRowInbox(inboxId: string) {
  const inboxes = useInboxes().data
  return productOf(useProducts(), inboxId)?.inbox ?? inboxes?.find((i) => i.id === inboxId)
}

export function RowProduct({ inboxId }: { inboxId: string }) {
  const inbox = useRowInbox(inboxId)
  if (!inbox) return null
  return (
    <>
      <Dot />
      <span className="flex min-w-0 items-center gap-1.5 @3xl:shrink-0">
        <ProductMark inbox={inbox} size="xs" />
        <span className="truncate">{inbox.name}</span>
      </span>
    </>
  )
}

export function Row({
  id,
  to,
  label,
  title,
  tags,
  sub,
  end,
  top,
  phoneSub,
  lead,
  meta,
  unread,
  current,
  cursor,
  pick,
  onOpen,
}: {
  id: string
  to: string
  label: string
  title: React.ReactNode
  tags?: React.ReactNode
  sub: React.ReactNode
  end?: React.ReactNode
  top?: React.ReactNode
  phoneSub?: React.ReactNode
  lead?: React.ReactNode
  meta?: React.ReactNode
  unread?: boolean
  current?: boolean
  cursor?: boolean
  pick?: RowPick
  onOpen?: () => void
}) {
  const { t } = useLingui()
  const phone = top !== undefined
  const compact = useDensity() === "compact"
  if (lead !== undefined)
    return (
      <div
        role="listitem"
        className={cn("group/row relative border-b", pick?.checked && "bg-brand-tint")}
        data-row-id={id}
      >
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
            "relative grid grid-cols-[32px_minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=true]:bg-brand-tint",
            compact ? "py-2" : "min-h-16 py-3",
            cursor && !current && "bg-muted"
          )}
        >
          {current && <span aria-hidden className="absolute start-0 top-2 bottom-2 w-0.5 rounded-full bg-brand" />}
          <span
            className={cn(
              "relative flex size-8",
              pick && (pick.selecting || pick.checked ? "invisible" : "group-hover/row:invisible")
            )}
          >
            {lead}
            {unread && (
              <span
                role="img"
                aria-label={t`Unread`}
                className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full border-2 border-card bg-brand"
              />
            )}
          </span>
          <span className="flex min-w-0 items-center gap-2 text-sm leading-5">
            <span className={cn("min-w-0 truncate font-semibold", !unread && "text-ink")}>{title}</span>
            {tags}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs leading-5">{end}</span>
          <span className="col-span-2 col-start-2 flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] text-ink-quiet">
            {sub}
          </span>
          {meta && (
            <span className="col-span-2 col-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-ink-quiet">
              {meta}
            </span>
          )}
        </Link>
        {pick && (
          <div
            className={cn(
              "absolute start-4 top-3 grid size-8 place-items-center",
              !(pick.selecting || pick.checked) && "opacity-0 group-hover/row:opacity-100 focus-within:opacity-100"
            )}
          >
            <Checkbox
              checked={pick.checked}
              aria-label={t`Select ${label}`}
              onCheckedChange={(_, { event }) => pick.onToggle(event instanceof MouseEvent && event.shiftKey)}
            />
          </div>
        )}
      </div>
    )
  return (
    <div
      role="listitem"
      className={cn("group/row relative border-b last:border-b-0", pick?.checked && "bg-brand-tint")}
      data-row-id={id}
    >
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
          "flex items-start gap-2.5 pe-4 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          compact ? "py-1.5" : "py-3",
          pick ? (phone ? "ps-4 @3xl:ps-11" : "ps-11") : "ps-4",
          cursor && !current && "bg-muted",
          current && "bg-brand-tint"
        )}
      >
        {current && <span aria-hidden className="absolute start-0 top-2 bottom-2 w-0.5 rounded-full bg-brand" />}
        <span
          role={unread ? "img" : undefined}
          aria-label={unread ? t`Unread` : undefined}
          className={cn("mt-2 size-2 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {phone && (
            <span className="flex min-w-0 items-center gap-1.5 text-sm @3xl:hidden">
              <span className="flex min-w-0 flex-1 items-center gap-1.5">{top}</span>
            </span>
          )}
          <span className="flex min-w-0 items-center gap-x-1.5 gap-y-1 @3xl:flex-wrap">
            <span className={cn("min-w-0 truncate text-[15px] leading-6", unread && "font-medium text-foreground")}>
              {title}
            </span>
            {tags && <span className={cn("contents", phone && "@max-3xl:hidden")}>{tags}</span>}
          </span>
          <span
            className={cn(
              "flex min-w-0 items-center gap-x-1.5 text-[13px] text-muted-foreground",
              phone && "@max-3xl:hidden"
            )}
          >
            {sub}
          </span>
          {phone && (
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground @3xl:hidden">
              {phoneSub}
            </span>
          )}
        </span>
        {end && (
          <span className={cn("flex shrink-0 items-center gap-2 self-center", phone && "@max-3xl:hidden")}>{end}</span>
        )}
      </Link>
      {pick && (
        <div className={cn("absolute start-4 flex", compact ? "top-2.5" : "top-4", phone && "@max-3xl:hidden")}>
          <Checkbox
            checked={pick.checked}
            aria-label={t`Select ${label}`}
            onCheckedChange={(_, { event }) => pick.onToggle(event instanceof MouseEvent && event.shiftKey)}
          />
        </div>
      )}
    </div>
  )
}
