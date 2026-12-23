import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Change } from "@/components/Change"
import { ProductMark } from "@/components/ProductMark"
import { Spark } from "@/components/Spark"
import { StatusBadge } from "@/components/StatusBadge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Wait } from "@/components/Wait"
import { byAttention, change, rate, type ProductRow } from "@/features/overview/data"
import { OverTarget } from "@/features/overview/OverTarget"
import { HealthNote } from "@/features/overview/HealthNote"
import { formatSpan } from "@/lib/format"
import { useMinute } from "@/lib/sla"

const SHOWN = 10

function None() {
  return (
    <span className="text-muted-foreground">
      <Trans>None</Trans>
    </span>
  )
}

function Name({ row }: { row: ProductRow }) {
  return (
    <Link
      to={`/products/${row.inbox.id}`}
      className="flex min-w-0 items-center gap-3 outline-none after:absolute after:inset-0 focus-visible:underline max-md:min-h-10"
    >
      <ProductMark inbox={row.inbox} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{row.inbox.name}</span>
        <HealthNote row={row} />
      </span>
    </Link>
  )
}

function Waiting({ row }: { row: ProductRow }) {
  const { i18n } = useLingui()
  const over = row.home.open_sla_breached
  return (
    <span className="inline-flex flex-col items-end gap-0.5 tabular-nums">
      {row.home.waiting === 0 ? (
        <None />
      ) : (
        <span className="inline-flex items-center gap-2">
          {row.home.waiting_since && <Wait since={row.home.waiting_since} />}
          <span className="font-medium">{new Intl.NumberFormat(i18n.locale).format(row.home.waiting)}</span>
        </span>
      )}
      <OverTarget count={over} product={row.inbox.id} className="text-xs" />
    </span>
  )
}

export function ProductTable({ rows: all }: { rows: ProductRow[] }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const [more, setMore] = useState(false)
  const rows = byAttention(all, now)
  const shown = more || rows.length <= SHOWN + 2 ? rows : rows.slice(0, SHOWN)
  const has = { visitors: rows.some((r) => r.visitors), status: rows.some((r) => r.status) }
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex min-h-11 items-center gap-2 border-b px-4">
        <h2 className="text-base leading-[22px] font-semibold">
          <Trans>Products</Trans>
          <span className="ms-2 text-[13px] font-normal text-ink-quiet tabular-nums">{rows.length}</span>
        </h2>
        <span className="ms-auto text-[13px] text-ink-quiet">
          <Trans>Needing attention first</Trans>
        </span>
      </header>
      <ul className="md:hidden">
        {shown.map((row) => (
          <li key={row.inbox.id} className="relative flex items-center gap-3 border-b px-4 py-3 last:border-b-0">
            <span className="min-w-0 flex-1">
              <Name row={row} />
            </span>
            <Waiting row={row} />
          </li>
        ))}
      </ul>
      <Table className="max-md:hidden">
        <TableHeader>
          <TableRow>
            <TableHead className="ps-4">
              <Trans>Product and health</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>Waiting</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>First reply</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>Satisfaction</Trans>
            </TableHead>
            {has.visitors && (
              <TableHead className="text-end">
                <Trans>Visitors, today</Trans>
              </TableHead>
            )}
            {has.status && (
              <TableHead className="pe-4 max-lg:hidden">
                <Trans>Status page</Trans>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((row) => {
            const { home, visitors, status } = row
            const happy = rate(home)
            const days = visitors?.days ?? []
            const week = days.slice(-7).reduce((n, d) => n + d, 0)
            const before = days.slice(-14, -7).reduce((n, d) => n + d, 0)
            return (
              <TableRow key={row.inbox.id} className="relative">
                <TableCell className="max-w-72 ps-4">
                  <Name row={row} />
                </TableCell>
                <TableCell className="text-end">
                  <Waiting row={row} />
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {home.median_first_reply_seconds === undefined ? (
                    <None />
                  ) : (
                    formatSpan(home.median_first_reply_seconds, i18n.locale)
                  )}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {happy === undefined ? <None /> : percent.format(happy)}
                </TableCell>
                {has.visitors && (
                  <TableCell className="text-end tabular-nums">
                    {visitors ? (
                      <span className="inline-flex items-center gap-2">
                        {number.format(visitors.today)}
                        <Spark data={days} className="h-5 w-12 text-muted-foreground max-lg:hidden" />
                        {days.length >= 14 && <Change value={Math.round((change(week, before) ?? 0) * 100) / 100} />}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        <Trans>Not measured</Trans>
                      </span>
                    )}
                  </TableCell>
                )}
                {has.status && (
                  <TableCell className="pe-4 max-lg:hidden">
                    {status ? <StatusBadge state={status} /> : <None />}
                  </TableCell>
                )}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      {shown.length < rows.length && (
        <Button variant="ghost" size="sm" className="m-2 self-start" onClick={() => setMore(true)}>
          <Plural value={rows.length} one="Show # product" other="Show all # products" />
        </Button>
      )}
      <p className="border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground max-md:hidden">
        <Trans>
          Health comes from who is waiting, satisfaction and the status page. Click a product to see only its work.
        </Trans>
      </p>
    </section>
  )
}
