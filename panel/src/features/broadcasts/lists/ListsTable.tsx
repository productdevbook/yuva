import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BoxTable } from "@/features/broadcasts/Box"
import { useArchiveList, useGrowth } from "@/features/broadcasts/listQueries"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function Month({ list }: { list: MailingList }) {
  const num = useNumber()
  const days = useGrowth(list.id, 30).data?.days ?? []
  const fresh = days.reduce((n, d) => n + d.new, 0)
  return (
    <span className="flex items-center justify-end gap-3">
      <Spark className="hidden h-5 w-20 lg:block" data={days.map((d) => d.new)} />
      <span className="w-12">{fresh > 0 ? `+${num(fresh)}` : "—"}</span>
    </span>
  )
}

function Rate({ list }: { list: MailingList }) {
  const percent = usePercent()
  const rate = useGrowth(list.id, 30).data?.confirmation_rate
  if (!list.double_opt_in || rate === undefined) return <span className="text-muted-foreground">—</span>
  return <span className={rate < 0.75 ? "text-warn" : undefined}>{percent(rate)}</span>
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
    <BoxTable>
      <Table aria-label={t`Lists`}>
        <TableHeader>
          <TableRow>
            <TableHead>{t`List`}</TableHead>
            <TableHead className="hidden md:table-cell">{t`Consent`}</TableHead>
            <TableHead className="text-end">{t`Subscribed`}</TableHead>
            {!archived && (
              <>
                <TableHead className="hidden text-end sm:table-cell">{t`Last 30 days`}</TableHead>
                <TableHead className="hidden text-end lg:table-cell">{t`Confirmed`}</TableHead>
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
            const product = productOf(products, l.inbox_id)
            const pending = num(l.counts.pending)
            const about = [many && product?.inbox.name, l.description].filter(Boolean).join(" · ")
            return (
              <TableRow key={l.id} data-row-id={l.id} className={cn("relative", cursorId === l.id && "bg-muted")}>
                <TableCell className="w-full max-w-0 md:w-auto md:max-w-96">
                  <span className="flex items-start gap-3">
                    {many && product && <ProductMark inbox={product.inbox} size="sm" className="mt-0.5" />}
                    <span className="flex min-w-0 flex-col">
                      <span className="flex min-w-0 items-center gap-2">
                        <Link
                          to={to(l.id)}
                          dir="auto"
                          className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                        >
                          {l.name}
                        </Link>
                        {!l.sender_ready && !archived && (
                          <span className="flex shrink-0 items-center gap-1 rounded-full border border-warn/40 px-1.5 text-xs text-warn">
                            <TriangleAlertIcon className="size-3" />
                            <Trans>Needs a sender</Trans>
                          </span>
                        )}
                      </span>
                      <span className="truncate text-xs text-muted-foreground" dir="auto">
                        {about || (l.public ? t`Public` : t`Private`)}
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {l.double_opt_in ? <Trans>Double opt-in</Trans> : <Trans>Single opt-in</Trans>}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  <span className="flex flex-col">
                    <span className="font-medium">{num(l.counts.subscribed)}</span>
                    {l.counts.pending > 0 && (
                      <span className={cn("text-xs", l.sender_ready ? "text-muted-foreground" : "text-warn")}>
                        <Trans>{pending} waiting to confirm</Trans>
                      </span>
                    )}
                  </span>
                </TableCell>
                {!archived && (
                  <>
                    <TableCell className="hidden text-end tabular-nums sm:table-cell">
                      <Month list={l} />
                    </TableCell>
                    <TableCell className="hidden text-end tabular-nums lg:table-cell">
                      <Rate list={l} />
                    </TableCell>
                    <TableCell className="hidden text-end tabular-nums md:table-cell">
                      {num(l.counts.unsubscribed)}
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
    </BoxTable>
  )
}
