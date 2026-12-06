import { useLingui } from "@lingui/react/macro"
import { Link, type To } from "react-router"

import { productColor } from "@/components/common/productColor"
import { InboxMark } from "@/components/common/InboxMark"
import { RowMark } from "@/components/common/RowMark"
import { formatDateTime, formatShort } from "@/components/common/text"
import { useRowPick, type Pick } from "@/hooks/use-row-pick"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export function InboxRow({
  id,
  inboxId,
  mark,
  sender,
  subject,
  snippet,
  at,
  unread,
  marks,
  trail,
  pick,
  current,
  cursor,
  to,
  onClick,
  testId = "list-row",
}: {
  id: string
  inboxId?: string
  mark?: React.ReactNode
  sender: string
  subject?: React.ReactNode
  snippet?: React.ReactNode
  at?: string
  unread?: boolean
  marks?: React.ReactNode
  trail?: React.ReactNode
  pick?: Pick
  current?: boolean
  cursor?: boolean
  to?: To
  onClick?: () => void
  testId?: string
}) {
  const { t, i18n } = useLingui()
  const inbox = useInboxes().data?.find((i) => i.id === inboxId)
  const { press, onPress } = useRowPick(pick, onClick)
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={cn("min-w-0 truncate text-body", unread ? "font-semibold text-foreground" : "text-fg2")}>
          {sender}
        </span>
        {marks}
        <span className="min-w-0 flex-1" />
        {at && (
          <time
            dateTime={at}
            title={formatDateTime(at, i18n.locale)}
            className="shrink-0 text-caption text-faint tabular-nums"
          >
            {formatShort(at, i18n.locale)}
          </time>
        )}
        {unread && (
          <span
            className="size-2 shrink-0 rounded-full bg-brand"
            role="img"
            aria-label={t`Unread`}
            data-testid="row-unread"
          />
        )}
      </span>
      <span className="flex min-w-0 items-center gap-2 text-small">
        <span className="min-w-0 flex-1 truncate text-faint">
          {subject && <span className={cn(unread ? "font-medium text-foreground" : "text-fg2")}>{subject}</span>}
          {subject && snippet && <span aria-hidden> · </span>}
          {snippet}
        </span>
        {trail}
      </span>
    </>
  )
  const inner =
    "flex min-w-0 flex-1 touch-pan-y flex-col gap-0.5 py-2.5 ps-2.5 pe-3 text-start outline-none select-none [-webkit-touch-callout:none]"
  return (
    <li
      className="group/row relative mx-2 flex min-w-0 items-start rounded-lg hover:bg-row-hover has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-inset data-cursor:bg-row-hover data-selected:bg-row-selected data-current:bg-row-selected"
      data-current={current || undefined}
      data-cursor={cursor || undefined}
      data-selected={pick?.checked || undefined}
      data-row-id={id}
      data-testid={testId}
      {...press}
    >
      <RowMark pick={pick} name={sender} title={inbox?.name} className="ms-2 mt-3 size-7">
        {mark ?? (
          <InboxMark name={inbox?.name ?? ""} color={inbox && productColor(inbox)} className="size-7 text-small" />
        )}
      </RowMark>
      {to !== undefined ? (
        <Link to={to} onClick={onPress} aria-current={current || undefined} draggable={false} className={inner}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onPress} aria-current={current || undefined} className={inner}>
          {body}
        </button>
      )}
    </li>
  )
}
