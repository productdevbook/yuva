import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useArchiveList, useGrowth } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function New({ list }: { list: MailingList }) {
  const num = useNumber()
  const days = useGrowth(list.id, 30).data?.days ?? []
  const fresh = days.reduce((n, d) => n + (list.double_opt_in ? d.confirmed : d.new), 0)
  return fresh > 0 && num(fresh)
}

function Restore({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const restore = useArchiveList(list.id)
  return (
    <Button
      variant="outline"
      size="sm"
      className="relative z-1"
      disabled={restore.isPending}
      onClick={() =>
        restore.mutate(false, { onSuccess: () => toast(t`List restored`), onError: (e) => toast(errorText(e)) })
      }
    >
      <Trans>Restore</Trans>
    </Button>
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
  const products = useProducts()
  const many = (products?.length ?? 0) > 1
  return (
    <TableBox>
      <Table aria-label={t`Lists`}>
        <TableHeader>
          <TableRow>
            <TableHead>{t`List`}</TableHead>
            <TableHead className="text-end">{t`Subscribed`}</TableHead>
            {!archived && (
              <>
                <TableHead className="hidden text-end sm:table-cell">{t`New this month`}</TableHead>
                <TableHead className="hidden text-end md:table-cell">{t`Unsubscribed`}</TableHead>
              </>
            )}
            {archived && canManage && (
              <TableHead>
                <span className="sr-only">{t`Restore`}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((l) => {
            const product = many ? productOf(products, l.inbox_id) : undefined
            return (
              <TableRow key={l.id} data-row-id={l.id} className={cn("relative", cursorId === l.id && "bg-muted")}>
                <TableCell>
                  <span className="flex items-center gap-3">
                    {product && <ProductMark inbox={product.inbox} size="sm" />}
                    <span className="flex min-w-0 flex-col">
                      <Link
                        to={to(l.id)}
                        dir="auto"
                        className="max-w-48 truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline sm:max-w-96"
                      >
                        {l.name}
                      </Link>
                      {!l.sender_ready && !archived ? (
                        <span className="flex items-center gap-1.5 text-warn">
                          <TriangleAlertIcon className="size-3.5" />
                          <Trans>Needs a sender</Trans>
                        </span>
                      ) : (
                        <span className="max-w-48 truncate text-muted-foreground sm:max-w-96" dir="auto">
                          {l.description || (l.public ? t`Public` : t`Private`)}
                        </span>
                      )}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-end tabular-nums">{num(l.counts.subscribed)}</TableCell>
                {!archived && (
                  <>
                    <TableCell className="hidden text-end tabular-nums sm:table-cell">
                      <New list={l} />
                    </TableCell>
                    <TableCell className="hidden text-end tabular-nums md:table-cell">
                      {l.counts.unsubscribed > 0 && num(l.counts.unsubscribed)}
                    </TableCell>
                  </>
                )}
                {archived && canManage && (
                  <TableCell className="text-end">
                    <Restore list={l} />
                  </TableCell>
                )}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}
