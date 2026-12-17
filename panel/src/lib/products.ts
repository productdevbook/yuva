import { useMemo } from "react"
import { useRoute } from "@hamur/adapter-react"

import { useQueryString } from "@/hooks/use-query"
import type { Inbox } from "@/lib/api"
import { isSupport, useInboxes } from "@/lib/workspace"

export type Product = { id: string; inbox: Inbox; inboxes: Inbox[] }

function groupProducts(inboxes: Inbox[]): Product[] {
  const visible = new Set(inboxes.map((i) => i.id))
  const owner = (i: Inbox) => (i.product_inbox_id && visible.has(i.product_inbox_id) ? i.product_inbox_id : i.id)
  return inboxes
    .filter((i) => owner(i) === i.id)
    .map((inbox) => ({ id: inbox.id, inbox, inboxes: inboxes.filter((i) => owner(i) === inbox.id) }))
}

export function productColor({ id, branding }: Inbox) {
  let sum = 0
  for (const ch of id) sum += ch.charCodeAt(0)
  return branding.color ?? `var(--product-${(sum % 6) + 1})`
}

export function useProducts() {
  const inboxes = useInboxes().data
  return useMemo(() => inboxes && groupProducts(inboxes), [inboxes])
}

export function productOf(products: Product[] | undefined, inboxId: string | null) {
  return inboxId ? products?.find((p) => p.inboxes.some((i) => i.id === inboxId)) : undefined
}

export function useProduct() {
  const products = useProducts()
  const { path: pathname } = useRoute()
  const search = useQueryString()
  const raw = /^\/products\/([^/]+)/.exec(pathname)?.[1] ?? new URLSearchParams(search).get("product") ?? ""
  const product = productOf(products, raw)
  return { id: products ? (product?.id ?? "") : raw, product }
}

export function useProductInbox() {
  const { id, product } = useProduct()
  return product && !isSupport(product.inbox) ? "" : id
}
