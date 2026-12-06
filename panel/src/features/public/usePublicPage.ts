import { productOf, useProduct, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

export function useInScope() {
  const products = useProducts()
  const { id } = useProduct()
  return (inboxId: string) => !id || productOf(products, inboxId)?.id === id
}

export function usePublicPage<T extends { inbox_id: string }>(items: T[] | undefined) {
  const inScope = useInScope()
  const { canManage } = useSession()
  const inboxes = useInboxes().data ?? []
  const taken = new Set(items?.map((p) => p.inbox_id))
  const pages = items?.filter((p) => inScope(p.inbox_id)) ?? []
  return {
    pages,
    current: pages.length === 1 ? pages[0] : undefined,
    missing: canManage && items ? inboxes.filter((i) => isSupport(i) && !taken.has(i.id) && inScope(i.id)) : [],
  }
}
