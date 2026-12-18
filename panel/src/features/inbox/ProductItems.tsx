import { useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import type { InboxAddress } from "@/features/inbox/address"
import type { useProducts } from "@/lib/products"

export function ProductItems({
  address,
  products,
}: {
  address: InboxAddress
  products: NonNullable<ReturnType<typeof useProducts>>
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  return (
    <DropdownMenuRadioGroup
      value={address.product}
      onValueChange={(v: string) => void navigate(address.href({ product: v || undefined }))}
    >
      <DropdownMenuRadioItem closeOnClick value="">
        {t`All products`}
      </DropdownMenuRadioItem>
      {products.map((p) => (
        <DropdownMenuRadioItem closeOnClick key={p.id} value={p.id}>
          <span className="truncate">{p.inbox.name}</span>
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
