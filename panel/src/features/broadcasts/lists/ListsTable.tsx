import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { ListTable, type ListColumn } from "@/components/List"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { useArchiveList, useNewThisMonth } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Month({ list }: { list: MailingList }) {
  const num = useNumber()
  return <span>+{num(useNewThisMonth(list.id) ?? 0)}</span>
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

function Name({ list, archived }: { list: MailingList; archived: boolean }) {
  const product = productOf(useProducts(), list.inbox_id)
  return (
    <div className="y-who">
      <ProductMark inbox={product?.inbox} />
      <span className="y-col">
        <span className="y-row">
          <b dir="auto" className="y-b5 y-el">
            {list.name}
          </b>
          {!list.sender_ready && !archived && (
            <Pill tone="warn">
              <TriangleAlertIcon aria-hidden />
              <Trans>Needs a sender</Trans>
            </Pill>
          )}
        </span>
        {list.description && <small dir="auto">{list.description}</small>}
      </span>
    </div>
  )
}

export function ListsTable({
  rows,
  to,
  cursorId,
  archived,
  sort,
}: {
  rows: MailingList[]
  to: (id: string) => string
  cursorId: string | null
  archived: boolean
  sort?: (key: string) => ListColumn<MailingList>["sort"]
}) {
  const { t } = useLingui()
  const num = useNumber()
  const { canManage } = useSession()
  const columns: ListColumn<MailingList>[] = [
    {
      key: "name",
      head: t`List`,
      width: "minmax(240px,2fr)",
      main: true,
      sort: sort?.("name"),
      cell: (l) => <Name list={l} archived={archived} />,
    },
    {
      key: "subscribed",
      head: t`Subscriber`,
      width: "100px",
      sort: sort?.("subscribed"),
      num: true,
      end: true,
      cell: (l) => <b className="y-b6">{num(l.counts.subscribed)}</b>,
    },
    ...(archived
      ? []
      : ([
          {
            key: "month",
            head: t`New this month`,
            width: "100px",
            num: true,
            from: "md",
            cell: (l) => <Month list={l} />,
          },
          {
            key: "pending",
            head: t({ message: "Waiting", context: "column of people" }),
            width: "120px",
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
            head: t({ message: "Unsubscribed", context: "column of people" }),
            width: "90px",
            num: true,
            from: "lg",
            phone: false,
            cell: (l) => num(l.counts.unsubscribed),
          },
        ] satisfies ListColumn<MailingList>[])),
    {
      key: "visibility",
      head: t`Visibility`,
      width: "120px",
      phone: false,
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
