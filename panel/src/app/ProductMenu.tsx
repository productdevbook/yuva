import { Trans } from "@lingui/react/macro"
import { BoxesIcon, ChevronDownIcon } from "lucide-react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { placeAt, scoped, usePlaces } from "@/app/places"
import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { useProduct, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"
import { slim, useSlim } from "@/app/SideMenu"

const ProductItems = lazy(() => import("@/app/ProductItems").then((m) => ({ default: m.ProductItems })))

export function ProductMenu({ wide }: { wide?: boolean }) {
  const products = useProducts()
  const { id, product } = useProduct()
  const { path: pathname } = useRoute()
  const places = usePlaces()
  const { navigate } = useRouter()
  const thin = slim(useSlim() && !!wide, "sm:max-lg:hidden")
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
        <Button
          variant={wide ? "outline" : "ghost"}
          className={
            wide
              ? cn(
                  "mb-2 h-9 w-full min-w-0 justify-start gap-2 px-2",
                  thin && "sm:max-lg:justify-center sm:max-lg:px-0"
                )
              : "h-9 min-w-0 gap-1.5 px-1.5"
          }
        >
          {product ? (
            <>
              <ProductMark inbox={product.inbox} size="sm" />
              <span className={cn("truncate font-medium", thin)}>{product.inbox.name}</span>
            </>
          ) : (
            <>
              {wide && <BoxesIcon aria-hidden className="text-ink-quiet" />}
              <span className={cn("truncate font-normal text-muted-foreground", thin)}>
                <Trans>All products</Trans>
              </span>
            </>
          )}
          <ChevronDownIcon className={cn("ms-auto size-3! text-muted-foreground", thin)} />
        </Button>
      }
    >
      <ProductItems products={products} current={id} onPick={pick} />
    </MenuButton>
  )
}
