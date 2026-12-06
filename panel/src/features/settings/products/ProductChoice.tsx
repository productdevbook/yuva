import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { PickField } from "@/features/settings/inputs"
import { suggestionFor } from "@/features/settings/products/suggestion"
import { isSupport, useInboxes } from "@/lib/workspace"

const NONE = "none"

export function ProductChoice({
  name,
  value,
  disabled,
  onChange,
}: {
  name: string
  value: string | null
  disabled?: boolean
  onChange: (id: string | null) => void
}) {
  const { t } = useLingui()
  const products = (useInboxes().data ?? []).filter(isSupport)
  const hidden = value !== null && !products.some((p) => p.id === value)
  const suggested = value === null && !disabled ? suggestionFor(name, products) : undefined
  const product = suggested?.name
  return (
    <>
      <PickField
        id="inbox-product"
        label={<Trans>Product</Trans>}
        hint={<Trans>Shown together with this product’s support conversations</Trans>}
        value={value ?? NONE}
        disabled={disabled}
        options={[
          [NONE, t`No product`],
          ...(hidden ? [[value, t`A product you cannot see`] as const] : []),
          ...products.map((p) => [p.id, p.name] as const),
        ]}
        onChange={(v) => onChange(v === NONE ? null : v)}
      />
      {suggested && (
        <Button type="button" variant="outline" className="self-start" onClick={() => onChange(suggested.id)}>
          <Trans>Belongs to {product}?</Trans>
        </Button>
      )}
    </>
  )
}
