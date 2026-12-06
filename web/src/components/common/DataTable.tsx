import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"

import { Skeleton } from "@/components/ui/skeleton"
import { useIsPhone } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

type ColumnSort = { active: boolean; desc: boolean; onSort: () => void; testId?: string }

export type DataColumn<T> = {
  key: string
  header: React.ReactNode
  cell: (row: T, index: number) => React.ReactNode
  align?: "start" | "end"
  width?: number
  title?: string
  sort?: ColumnSort
  cellClassName?: (row: T) => string | undefined
  cellTitle?: (row: T) => string | undefined
}

const FIGURE_WIDTH = 112

function SortButton<T>({ column, sort: s }: { column: DataColumn<T>; sort: ColumnSort }) {
  return (
    <button
      type="button"
      onClick={s.onSort}
      title={column.title}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        s.active && "text-foreground"
      )}
      data-testid={s.testId}
    >
      <span className="truncate">{column.header}</span>
      {s.active &&
        (s.desc ? (
          <ArrowDownIcon aria-hidden className="size-3 shrink-0" />
        ) : (
          <ArrowUpIcon aria-hidden className="size-3 shrink-0" />
        ))}
    </button>
  )
}

function Stacked<T>({
  columns,
  row,
  index,
  testId,
}: {
  columns: DataColumn<T>[]
  row: T
  index: number
  testId?: string
}) {
  const [first, ...figures] = columns
  return (
    <li className="flex flex-col gap-1.5 border-b border-hairline py-3 text-small last:border-b-0" data-testid={testId}>
      <div className="min-w-0">{first.cell(row, index)}</div>
      <dl className="m-0 flex flex-col gap-1">
        {figures.map((c) => (
          <div key={c.key} className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{c.header}</dt>
            <dd className={cn("m-0 min-w-0 flex-1 text-end tabular-nums", c.cellClassName?.(row))}>
              {c.cell(row, index)}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  )
}

function Header<T>({ column, first }: { column: DataColumn<T>; first: boolean }) {
  const end = (column.align ?? (first ? "start" : "end")) === "end"
  const s = column.sort
  return (
    <th
      scope="col"
      className={cn(
        "h-8 px-3 text-caption font-medium whitespace-nowrap text-muted-foreground",
        end ? "text-end" : "text-start",
        first && "sticky start-0 z-1 bg-background ps-4"
      )}
      aria-sort={s?.active ? (s.desc ? "descending" : "ascending") : undefined}
      title={s ? undefined : column.title}
    >
      {s ? <SortButton column={column} sort={s} /> : <span className="block truncate">{column.header}</span>}
    </th>
  )
}

function Cells<T>({ columns, row, index }: { columns: DataColumn<T>[]; row: T; index: number }) {
  return columns.map((c, i) => {
    const first = i === 0
    const end = (c.align ?? (first ? "start" : "end")) === "end"
    const className = cn(
      "h-9 px-3 py-1.5",
      end ? "text-end tabular-nums" : "text-start",
      first
        ? "sticky start-0 z-1 truncate bg-background ps-4 font-normal group-hover/row:bg-subtle group-data-[cursor]/row:bg-subtle"
        : "whitespace-nowrap",
      c.cellClassName?.(row)
    )
    const content = c.cell(row, index)
    return first ? (
      <th key={c.key} scope="row" className={className} title={c.cellTitle?.(row)}>
        {content}
      </th>
    ) : (
      <td key={c.key} className={className} title={c.cellTitle?.(row)}>
        {content}
      </td>
    )
  })
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  label,
  loading,
  empty,
  total,
  footer,
  onRowClick,
  rowId,
  cursor,
  rowTestId,
  totalTestId,
  firstWidth = 200,
  look = "boxed",
  stack,
  testId,
  tableTestId,
  className,
}: {
  columns: DataColumn<T>[]
  rows: T[]
  rowKey: (row: T, index: number) => string
  label?: string
  loading?: boolean
  empty?: React.ReactNode
  total?: T
  footer?: React.ReactNode
  onRowClick?: (row: T) => void
  rowId?: (row: T) => string
  cursor?: string | null
  rowTestId?: string
  totalTestId?: string
  firstWidth?: number
  look?: "boxed" | "ruled"
  stack?: boolean
  testId?: string
  tableTestId?: string
  className?: string
}) {
  const phone = useIsPhone()
  if (stack && phone && loading) return <Skeleton className="h-24 w-full" />
  if (stack && phone && rows.length > 0)
    return (
      <div className={className} data-testid={testId}>
        {columns.some((c) => c.sort) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 pb-2 text-caption text-muted-foreground">
            {columns.map((c) => c.sort && <SortButton key={c.key} column={c} sort={c.sort} />)}
          </div>
        )}
        <ul className="m-0 list-none border-y border-hairline p-0" aria-label={label}>
          {rows.map((r, i) => (
            <Stacked key={rowKey(r, i)} columns={columns} row={r} index={i} testId={rowTestId} />
          ))}
          {total !== undefined && <Stacked columns={columns} row={total} index={-1} testId={totalTestId} />}
        </ul>
      </div>
    )
  const figures = columns.slice(1).reduce((sum, c) => sum + (c.width ?? FIGURE_WIDTH), 0)
  const span = columns.length
  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden bg-background",
        look === "ruled" ? "border-y border-hairline" : "rounded-lg border border-hairline",
        className
      )}
      data-testid={testId}
    >
      <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
        <table
          className="w-full table-fixed border-collapse text-small [--first:calc(var(--first-min)*1px)] phone:[--first:44vw]"
          style={
            {
              "--first-min": firstWidth,
              minWidth: `calc(var(--first) + ${figures}px)`,
            } as React.CSSProperties
          }
          data-testid={tableTestId}
        >
          {label && <caption className="sr-only">{label}</caption>}
          <colgroup>
            <col />
            {columns.slice(1).map((c) => (
              <col key={c.key} style={{ width: c.width ?? FIGURE_WIDTH }} />
            ))}
          </colgroup>
          <thead className="border-b border-hairline">
            <tr>
              {columns.map((c, i) => (
                <Header key={c.key} column={c} first={i === 0} />
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={span} className="p-4">
                  <Skeleton className="h-24 w-full" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              empty !== undefined && (
                <tr>
                  <td colSpan={span} className="px-4 py-6 text-start text-muted-foreground">
                    {empty}
                  </td>
                </tr>
              )
            ) : (
              rows.map((r, i) => {
                const id = rowId?.(r)
                return (
                  <tr
                    key={rowKey(r, i)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    className={cn(
                      "group/row border-b border-hairline last:border-b-0 hover:bg-subtle data-[cursor]:bg-subtle",
                      onRowClick && "cursor-pointer"
                    )}
                    data-row-id={id}
                    data-cursor={id !== undefined && id === cursor ? "" : undefined}
                    data-testid={rowTestId}
                  >
                    <Cells columns={columns} row={r} index={i} />
                  </tr>
                )
              })
            )}
          </tbody>
          {total !== undefined && !loading && (
            <tfoot className="border-t border-hairline font-medium" data-testid={totalTestId}>
              <tr className="group/row">
                <Cells columns={columns} row={total} index={-1} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {footer && <div className="flex items-center justify-center border-t border-hairline p-1.5">{footer}</div>}
    </div>
  )
}
