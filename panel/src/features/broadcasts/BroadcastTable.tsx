import { useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { ProductMark } from "@/components/ProductMark"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { deletable } from "@/features/broadcasts/state"
import { useDuplication } from "@/features/broadcasts/useDuplication"
import { RowMenu } from "@/features/settings/RowMenu"
import type { Selection } from "@/hooks/use-selection"
import type { Broadcast } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"

export type Figure = Omit<ListColumn<Broadcast>, "main" | "end">

function BroadcastMenu({ b }: { b: Broadcast }) {
  return (
    <span className="relative z-1 flex justify-end">
      <RowMenu name={b.name} actions={useDuplication(b)} />
    </span>
  )
}

function Name({
  b,
  about: About,
  many,
}: {
  b: Broadcast
  about: React.ComponentType<{ b: Broadcast }>
  many: boolean
}) {
  const products = useProducts()
  const product = many ? productOf(products, b.inbox_id) : undefined
  return (
    <span className="flex min-w-0 items-center gap-3">
      {product && <ProductMark inbox={product.inbox} />}
      <span className="flex min-w-0 flex-col">
        <span dir="auto" className="truncate font-medium">
          {b.name}
        </span>
        <span dir="auto" className="truncate text-[13px] text-ink-quiet">
          <About b={b} />
        </span>
      </span>
    </span>
  )
}

export function BroadcastTable({
  label,
  head,
  rows,
  about,
  figures,
  to,
  cursorId,
  selection,
  bulk,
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
  bulk?: React.ReactNode
  menu?: boolean
}) {
  const { t } = useLingui()
  const many = (useProducts()?.length ?? 0) > 1
  const columns: ListColumn<Broadcast>[] = [
    {
      key: "name",
      head,
      width: "minmax(240px,2.2fr)",
      main: true,
      cell: (b) => <Name b={b} about={about} many={many} />,
    },
    { key: "state", head: t`Status`, width: "minmax(112px,0.8fr)", end: true, cell: (b) => <BroadcastState b={b} /> },
    ...figures,
    ...(menu
      ? [
          {
            key: "menu",
            head: "",
            width: "40px",
            phone: false as const,
            cell: (b: Broadcast) => <BroadcastMenu b={b} />,
          },
        ]
      : []),
  ]
  return (
    <ListTable
      label={label}
      columns={columns}
      rows={rows}
      rowKey={(b) => b.id}
      to={to}
      name={(b) => b.name}
      selection={selection}
      selectable={deletable}
      cursorId={cursorId}
      bulk={bulk}
    />
  )
}
