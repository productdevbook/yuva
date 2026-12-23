import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import { whenOf } from "@/features/broadcasts/state"
import { useListNames } from "@/features/broadcasts/trigger"
import type { Broadcast } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"

export function BroadcastLine({ b, people: count }: { b: Broadcast; people?: number }) {
  const { i18n } = useLingui()
  const products = useProducts()
  const listName = useListNames(b.inbox_id)
  const product = productOf(products, b.inbox_id ?? null)
  const people = count ?? b.counts.recipients
  const when = whenOf(b)
  const parts = [
    product?.inbox.name,
    ...b.audience.list_ids.map(listName),
    people > 0 && plural(people, { one: "# person", other: "# people" }),
    when && formatShort(when, i18n.locale),
  ].filter(Boolean)
  return <span>{parts.join(" · ")}</span>
}
