import { scoped } from "@/app/places"
import { useProduct } from "@/lib/products"

export function useScoped() {
  const product = useProduct().id
  return (to: string) => scoped(to, product)
}
