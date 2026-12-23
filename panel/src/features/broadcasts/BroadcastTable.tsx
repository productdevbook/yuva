import { useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { ProductMark } from "@/components/ProductMark"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { deletable } from "@/features/broadcasts/state"
import type { Selection } from "@/hooks/use-selection"
import type { Broadcast } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"

export type Figure = Omit<ListColumn<Broadcast>, "main" | "end">

function Name({ b, about: About }: { b: Broadcast; about: React.ComponentType<{ b: Broadcast }> }) {
  const product = productOf(useProducts(), b.inbox_id)
  return (
    <span className="flex min-w-0 items-center gap-3">
      <ProductMark inbox={product?.inbox} />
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
  sort,
  hidden,
  to,
  cursorId,
  selection,
  bulk,
}: {
  label: string
  head: string
  rows: Broadcast[]
  about: React.ComponentType<{ b: Broadcast }>
  figures: Figure[]
  sort?: (key: string) => ListColumn<Broadcast>["sort"]
  hidden?: string[]
  to: (b: Broadcast) => string
  cursorId: string | null
  selection?: Selection
  bulk?: React.ReactNode
}) {
  const { t } = useLingui()
  const base: ListColumn<Broadcast>[] = [
    {
      key: "name",
      head,
      width: "minmax(240px,2.4fr)",
      main: true,
      cell: (b) => <Name b={b} about={about} />,
    },
    { key: "state", head: t`Status`, width: "130px", end: true, cell: (b) => <BroadcastState b={b} /> },
    ...figures,
  ]
  const columns = base.map((c) => ({ ...c, sort: sort?.(c.key) }))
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
      hidden={hidden}
    />
  )
}
