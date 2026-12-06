import { useLingui } from "@lingui/react/macro"

import { RemovableChip } from "@/components/RemovableChip"
import { useAddress } from "@/hooks/use-address"
import { useProduct } from "@/lib/products"

export function ScopeChip() {
  const { t } = useLingui()
  const { set } = useAddress()
  const name = useProduct().product?.inbox.name
  if (!name) return null
  return (
    <RemovableChip label={t`Show all products, not only ${name}`} onRemove={() => set({ product: "" })}>
      {name}
    </RemovableChip>
  )
}
