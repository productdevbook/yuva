import { useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BoxTable } from "@/features/broadcasts/Box"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { deletable } from "@/features/broadcasts/state"
import { useDuplication } from "@/features/broadcasts/useDuplication"
import { RowMenu } from "@/features/settings/RowMenu"
import type { Selection } from "@/hooks/use-selection"
import type { Broadcast } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

export type Figure = {
  key: string
  head: string
  help?: string
  from?: "sm" | "md"
  cell: (b: Broadcast) => React.ReactNode
}

const FROM = { sm: "hidden sm:table-cell", md: "hidden md:table-cell" }

function BroadcastMenu({ b }: { b: Broadcast }) {
  return <RowMenu name={b.name} actions={useDuplication(b)} />
}

export function BroadcastTable({
  label,
  head,
  rows,
  about: About,
  figures,
  to,
  cursorId,
  selection,
  menu,
}: {
  label: string
  head: string
  rows: Broadcast[]
  about: React.ComponentType<{ b: Broadcast }>
  figures: Figure[]
  to: (b: Broadcast) => string
  cursorId: string | null
  selection?: Selection
  menu?: boolean
}) {
  const { t } = useLingui()
  const products = useProducts()
  const many = (products?.length ?? 0) > 1
  return (
    <BoxTable>
      <Table aria-label={label}>
        <TableHeader>
          <TableRow>
            {selection && (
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
            <TableHead className="hidden sm:table-cell">{t`Status`}</TableHead>
            {figures.map((f) => (
              <TableHead key={f.key} title={f.help} className={cn("text-end", f.from && FROM[f.from])}>
                {f.head}
              </TableHead>
            ))}
            {menu && (
              <TableHead className="w-10">
                <span className="sr-only">{t`Row actions`}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((b) => {
            const { name } = b
            const product = many ? productOf(products, b.inbox_id) : undefined
            return (
              <TableRow
                key={b.id}
                data-row-id={b.id}
                data-state={selection?.has(b.id) ? "selected" : undefined}
                className={cn("relative", cursorId === b.id && "bg-muted")}
              >
                {selection && (
                  <TableCell className="relative z-1">
                    {deletable(b) && (
                      <Checkbox
                        aria-label={t`Select ${name}`}
                        checked={selection.has(b.id)}
                        onCheckedChange={(_, { event }) =>
                          selection.toggle(b.id, event instanceof MouseEvent && event.shiftKey)
                        }
                      />
                    )}
                  </TableCell>
                )}
                <TableCell className="w-full max-w-0 sm:w-auto sm:max-w-none">
                  <span className="flex items-start gap-3">
                    {product && <ProductMark inbox={product.inbox} size="sm" className="mt-0.5" />}
                    <span className="flex min-w-0 flex-col">
                      <Link
                        to={to(b)}
                        dir="auto"
                        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline sm:max-w-80"
                      >
                        {name}
                      </Link>
                      <span className="truncate text-xs text-muted-foreground sm:max-w-80" dir="auto">
                        <About b={b} />
                      </span>
                      <span className="mt-1 sm:hidden">
                        <BroadcastState b={b} />
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <BroadcastState b={b} />
                </TableCell>
                {figures.map((f) => (
                  <TableCell key={f.key} className={cn("text-end tabular-nums", f.from && FROM[f.from])}>
                    {f.cell(b)}
                  </TableCell>
                ))}
                {menu && (
                  <TableCell className="relative z-1">
                    <BroadcastMenu b={b} />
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
