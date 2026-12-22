import { Trans } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { placeAt, scoped, usePlaces } from "@/app/places"
import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { useProduct, useProducts } from "@/lib/products"

const ProductItems = lazy(() => import("@/app/ProductItems").then((m) => ({ default: m.ProductItems })))

export function ProductMenu() {
  const products = useProducts()
  const { id, product } = useProduct()
  const { path: pathname } = useRoute()
  const places = usePlaces()
  const { navigate } = useRouter()
  if (!products || products.length < 2) return null
  const pick = (next: string) => {
    const place = placeAt(places, pathname)
    const home = pathname === "/" || pathname.startsWith("/products/") || !place
    void navigate(home ? (next ? `/products/${next}` : "/") : scoped(place.to, next))
  }
  return (
    <MenuButton
      align="start"
      className="min-w-64"
      button={
        <Button variant="ghost" className="h-9 min-w-0 gap-1.5 px-1.5">
          {product ? (
            <>
              <ProductMark inbox={product.inbox} size="sm" />
              <span className="truncate font-medium">{product.inbox.name}</span>
            </>
          ) : (
            <span className="font-normal text-muted-foreground">
              <Trans>All products</Trans>
            </span>
          )}
          <ChevronDownIcon className="size-3! text-muted-foreground" />
        </Button>
      }
    >
      <ProductItems products={products} current={id} onPick={pick} />
    </MenuButton>
  )
}
