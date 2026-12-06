import { useContext, useMemo } from "react"
import {
  createPath,
  parsePath,
  UNSAFE_NavigationContext as NavigationContext,
  type Navigator,
  type To,
} from "react-router"

import { within } from "@/components/shell/places"
import { productOf, useProducts, type Product } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

const SCOPED = [
  "/contacts",
  "/broadcasts",
  "/knowledge",
  "/updates",
  "/board",
  "/status",
  "/incidents",
  "/monitors",
  "/docs",
  "/insights",
  "/analytics",
  "/reports",
  "/team",
]

function carry(to: To, products: Product[] | undefined): To {
  const { pathname = "/", search = "", hash = "" } = typeof to === "string" ? parsePath(to) : to
  const next = new URLSearchParams(search)
  if (next.get("product")) return to
  if (next.has("product")) {
    next.delete("product")
    const rest = next.toString()
    return { pathname, search: rest ? `?${rest}` : "", hash }
  }
  const current = new URLSearchParams(window.location.search).get("product")
  if (!current) return to
  const inbox = pathname === "/" || within(pathname, "/inbox")
  if (!inbox && !SCOPED.some((root) => within(pathname, root))) return to
  const product = productOf(products, current)
  if (products && !product) return to
  if (!inbox && product && !isSupport(product.inbox)) return to
  const added = `product=${encodeURIComponent(current)}`
  return { pathname, search: search.length > 1 ? `${search}&${added}` : `?${added}`, hash }
}

export function ProductScope({ children }: { children: React.ReactNode }) {
  const context = useContext(NavigationContext)
  const products = useProducts()
  const value = useMemo(() => {
    const { navigator } = context
    const scoped: Navigator = Object.assign(Object.create(navigator) as Navigator, {
      createHref: (to: To) => navigator.createHref(carry(to, products)),
      push: ((to, state, options) => {
        const target = carry(to, products)
        const same = target !== to && navigator.createHref(target) === createPath(window.location)
        ;(same ? navigator.replace : navigator.push)(target, state, options)
      }) satisfies Navigator["push"],
      replace: ((to, state, options) =>
        navigator.replace(carry(to, products), state, options)) satisfies Navigator["replace"],
    })
    return { ...context, navigator: scoped }
  }, [context, products])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}
