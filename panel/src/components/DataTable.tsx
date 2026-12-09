import { useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

const FROM = { sm: "hidden @sm:table-cell", md: "hidden @xl:table-cell", lg: "hidden @3xl:table-cell" }

export type Column<R> = {
  key: string
  head: React.ReactNode
  help?: string
  cell: (row: R) => React.ReactNode
  text?: boolean
  from?: keyof typeof FROM
  sort?: { desc?: boolean; active: boolean; onSort: () => void }
}

export function DataTable<R>({
  label,
  columns,
  rows,
  rowKey,
  loading,
  empty,
  total,
}: {
  label: string
  columns: Column<R>[]
  rows: R[]
  rowKey: (row: R, index: number) => string
  loading?: boolean
  empty?: React.ReactNode
  total?: R
}) {
  const { t } = useLingui()
  const place = (c: Column<R>) => cn(!c.text && "text-end tabular-nums", c.from && FROM[c.from])
  const cells = (row: R) =>
    columns.map((c) => (
      <TableCell key={c.key} className={cn(place(c), c.text && "max-w-44 truncate sm:max-w-80")}>
        {c.cell(row)}
      </TableCell>
    ))
  if (!loading && rows.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <TableBox>
      <Table aria-label={label} aria-busy={loading}>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead
                key={c.key}
                title={c.help}
                className={place(c)}
                aria-sort={c.sort?.active ? (c.sort.desc ? "descending" : "ascending") : undefined}
              >
                {c.sort ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn("-mx-2.5", c.sort.active ? "text-foreground" : "text-muted-foreground")}
                    onClick={c.sort.onSort}
                    aria-description={t`Sort by this column`}
                  >
                    {c.head}
                    {c.sort.active && (c.sort.desc ? <ArrowDownIcon /> : <ArrowUpIcon />)}
                  </Button>
                ) : (
                  c.head
                )}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 5 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={columns.length}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : rows.map((row, i) => <TableRow key={rowKey(row, i)}>{cells(row)}</TableRow>)}
        </TableBody>
        {total !== undefined && !loading && (
          <TableFooter>
            <TableRow>{cells(total)}</TableRow>
          </TableFooter>
        )}
      </Table>
    </TableBox>
  )
}
