import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "react-router"

import { ProductMark } from "@/components/ProductMark"
import { Spark } from "@/components/Spark"
import { StatusBadge } from "@/components/StatusBadge"
import { Button } from "@/components/ui/button"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Wait } from "@/components/Wait"
import { rate, type ProductRow } from "@/features/overview/data"
import { formatSpan } from "@/lib/format"

const SHOWN = 10

function None() {
  return (
    <span className="text-muted-foreground">
      <Trans>None</Trans>
    </span>
  )
}

export function ProductTable({ rows }: { rows: ProductRow[] }) {
  const { i18n } = useLingui()
  const [all, setAll] = useState(false)
  const shown = all || rows.length <= SHOWN + 2 ? rows : rows.slice(0, SHOWN)
  const has = {
    reply: rows.some((r) => r.home.median_first_reply_seconds !== undefined),
    rating: rows.some((r) => rate(r.home) !== undefined),
    visitors: rows.some((r) => r.visitors),
    status: rows.some((r) => r.status),
  }
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  return (
    <section className="flex flex-col items-start gap-2">
      <h2 className="font-medium">
        <Trans>Products</Trans>
      </h2>
      <TableBox>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Product</Trans>
              </TableHead>
              <TableHead className="text-end">
                <Trans>Waiting</Trans>
              </TableHead>
              {has.reply && (
                <TableHead className="hidden text-end md:table-cell">
                  <Trans>First reply</Trans>
                </TableHead>
              )}
              {has.rating && (
                <TableHead className="hidden text-end md:table-cell">
                  <Trans>Satisfaction</Trans>
                </TableHead>
              )}
              {has.visitors && (
                <>
                  <TableHead className="text-end">
                    <Trans>Visitors today</Trans>
                  </TableHead>
                  <TableHead className="hidden lg:table-cell" />
                </>
              )}
              {has.status && (
                <TableHead className="hidden sm:table-cell">
                  <Trans>Status</Trans>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map(({ inbox, home, visitors, status }) => {
              const happy = rate(home)
              return (
                <TableRow key={inbox.id} className="relative">
                  <TableCell>
                    <Link
                      to={`/products/${inbox.id}`}
                      className="flex items-center gap-3 font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                    >
                      <ProductMark inbox={inbox} />
                      <span className="max-w-32 truncate sm:max-w-60">{inbox.name}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {home.waiting > 0 ? (
                      <span className="inline-flex items-center gap-2">
                        {home.waiting_since && <Wait since={home.waiting_since} />}
                        <span className="font-medium">{number.format(home.waiting)}</span>
                      </span>
                    ) : (
                      <None />
                    )}
                  </TableCell>
                  {has.reply && (
                    <TableCell className="hidden text-end tabular-nums md:table-cell">
                      {home.median_first_reply_seconds === undefined ? (
                        <None />
                      ) : (
                        formatSpan(home.median_first_reply_seconds, i18n.locale)
                      )}
                    </TableCell>
                  )}
                  {has.rating && (
                    <TableCell className="hidden text-end tabular-nums md:table-cell">
                      {happy === undefined ? <None /> : percent.format(happy)}
                    </TableCell>
                  )}
                  {has.visitors && (
                    <>
                      <TableCell className="text-end tabular-nums">
                        {visitors ? number.format(visitors.today) : <None />}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {visitors && <Spark data={visitors.days} />}
                      </TableCell>
                    </>
                  )}
                  {has.status && (
                    <TableCell className="hidden sm:table-cell">{status && <StatusBadge state={status} />}</TableCell>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableBox>
      {shown.length < rows.length && (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          <Plural value={rows.length} one="Show # product" other="Show all # products" />
        </Button>
      )}
    </section>
  )
}
