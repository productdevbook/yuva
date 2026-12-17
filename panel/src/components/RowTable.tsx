import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Rows } from "@/hooks/use-rows"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

const FROM = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" }

export type RowColumn<T> = {
  key: string
  head: string
  from?: keyof typeof FROM
  text?: boolean
  cell: (row: T) => React.ReactNode
}

export function RowTable<T extends { id: string }>({
  list,
  head,
  name,
  about,
  inboxOf,
  columns,
  bare,
}: {
  list: Rows<T>
  head: string
  name: (row: T) => string
  about?: (row: T) => React.ReactNode
  inboxOf?: (row: T) => string | undefined
  columns: RowColumn<T>[]
  bare?: boolean
}) {
  const { t } = useLingui()
  const products = useProducts()
  const many = (products?.length ?? 0) > 1
  const { selection, selectable, cursorId } = list
  const side = (c: RowColumn<T>) => cn(!c.text && "text-end tabular-nums", c.from && FROM[c.from])
  return (
    <TableBox bare={bare}>
      <Table aria-label={list.title}>
        <TableHeader>
          <TableRow>
            {selectable && (
              <TableHead className="w-10">
                <Checkbox
                  aria-label={t`Select all shown`}
                  checked={selection.all}
                  indeterminate={selection.count > 0 && !selection.all}
                  onCheckedChange={selection.toggleAll}
                />
              </TableHead>
            )}
            <TableHead>{head}</TableHead>
            {columns.map((c) => (
              <TableHead key={c.key} className={side(c)}>
                {c.head}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.rows.map((row) => {
            const title = name(row)
            const below = about?.(row)
            const product = many && inboxOf ? productOf(products, inboxOf(row) ?? null) : undefined
            return (
              <TableRow
                key={row.id}
                data-row-id={row.id}
                data-state={selection.has(row.id) ? "selected" : undefined}
                className={cn("relative", cursorId === row.id && "bg-muted")}
              >
                {selectable && (
                  <TableCell className="relative z-1">
                    {selectable(row) && (
                      <Checkbox
                        aria-label={t`Select ${title}`}
                        checked={selection.has(row.id)}
                        onCheckedChange={(_, { event }) =>
                          selection.toggle(row.id, event instanceof MouseEvent && event.shiftKey)
                        }
                      />
                    )}
                  </TableCell>
                )}
                <TableCell className="w-full max-w-0">
                  <span className="flex items-center gap-3">
                    {product && <ProductMark inbox={product.inbox} size="sm" />}
                    <span className="flex min-w-0 flex-col">
                      <Link
                        to={list.to(row)}
                        dir="auto"
                        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      >
                        {title}
                      </Link>
                      {below && <span className="truncate text-muted-foreground">{below}</span>}
                    </span>
                  </span>
                </TableCell>
                {columns.map((c) => (
                  <TableCell key={c.key} className={side(c)}>
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}
