import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { ListTable, type ListColumn } from "@/components/List"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { useArchiveList, useGrowth } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Month({ list }: { list: MailingList }) {
  const num = useNumber()
  const days = useGrowth(list.id, 30).data?.days ?? []
  const fresh = days.reduce((n, d) => n + d.new, 0)
  return (
    <span className="flex items-center justify-end gap-3">
      <Spark className="hidden h-5 w-16 xl:block" data={days.map((d) => d.new)} />
      <span>{fresh > 0 ? `+${num(fresh)}` : "–"}</span>
    </span>
  )
}

function Restore({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const restore = useArchiveList(list.id)
  return (
    <span className="relative z-1 flex justify-end">
      <Button
        variant="outline"
        size="sm"
        disabled={restore.isPending}
        onClick={() =>
          restore.mutate(false, { onSuccess: () => toast(t`List restored`), onError: (e) => toast(errorText(e)) })
        }
      >
        <Trans>Restore</Trans>
      </Button>
    </span>
  )
}

function Name({ list, many, archived }: { list: MailingList; many: boolean; archived: boolean }) {
  const products = useProducts()
  const product = many ? productOf(products, list.inbox_id) : undefined
  return (
    <span className="flex min-w-0 items-center gap-3">
      {product && <ProductMark inbox={product.inbox} />}
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span dir="auto" className="truncate font-medium">
            {list.name}
          </span>
          {!list.sender_ready && !archived && (
            <Pill tone="warn">
              <TriangleAlertIcon aria-hidden />
              <Trans>Needs a sender</Trans>
            </Pill>
          )}
        </span>
        {list.description && (
          <span dir="auto" className="truncate text-[13px] text-ink-quiet">
            {list.description}
          </span>
        )}
      </span>
    </span>
  )
}

export function ListsTable({
  rows,
  to,
  cursorId,
  archived,
}: {
  rows: MailingList[]
  to: (id: string) => string
  cursorId: string | null
  archived: boolean
}) {
  const { t } = useLingui()
  const num = useNumber()
  const { canManage } = useSession()
  const many = (useProducts()?.length ?? 0) > 1
  const columns: ListColumn<MailingList>[] = [
    {
      key: "name",
      head: t`List`,
      width: "minmax(240px,2.2fr)",
      main: true,
      cell: (l) => <Name list={l} many={many} archived={archived} />,
    },
    {
      key: "subscribed",
      head: t`Subscribed`,
      width: "minmax(80px,0.7fr)",
      num: true,
      end: true,
      cell: (l) => <span className="font-semibold">{num(l.counts.subscribed)}</span>,
    },
    ...(archived
      ? []
      : ([
          {
            key: "month",
            head: t`Last 30 days`,
            width: "minmax(96px,0.8fr)",
            num: true,
            from: "md",
            phone: false,
            cell: (l) => <Month list={l} />,
          },
          {
            key: "pending",
            head: t`Waiting`,
            width: "minmax(80px,0.7fr)",
            num: true,
            from: "lg",
            phone: false,
            cell: (l) => (
              <span className={l.counts.pending > 0 && !l.sender_ready ? "text-warn" : undefined}>
                {num(l.counts.pending)}
              </span>
            ),
          },
          {
            key: "left",
            head: t`Unsubscribed`,
            width: "minmax(80px,0.7fr)",
            num: true,
            from: "lg",
            phone: false,
            cell: (l) => num(l.counts.unsubscribed),
          },
        ] satisfies ListColumn<MailingList>[])),
    {
      key: "visibility",
      head: t`Visibility`,
      width: "minmax(96px,0.8fr)",
      cell: (l) => (l.public ? <Pill tone="info">{t`Public`}</Pill> : <Pill>{t`Private`}</Pill>),
    },
    ...(archived && canManage
      ? [{ key: "restore", head: "", width: "96px", cell: (l: MailingList) => <Restore list={l} /> }]
      : []),
  ]
  return (
    <ListTable
      label={t`Lists`}
      columns={columns}
      rows={rows}
      rowKey={(l) => l.id}
      to={(l) => to(l.id)}
      name={(l) => l.name}
      cursorId={cursorId}
    />
  )
}
