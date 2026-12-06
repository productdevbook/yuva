import { Trans, useLingui } from "@lingui/react/macro"

import { ProductMark } from "@/components/ProductMark"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { productOf, useProducts } from "@/lib/products"
import { sourceOf, useSourceText } from "@/lib/source"

export function Product({ onMove }: { onMove?: () => void }) {
  const { t } = useLingui()
  const { c, channel, inbox } = useCurrent()
  const sourceText = useSourceText()
  const product = productOf(useProducts(), c.inbox_id)
  const shown = product?.inbox ?? inbox
  if (!shown) return null
  const source = sourceOf(c, channel)
  return (
    <Section title={<Trans>Product</Trans>} edit={onMove ? { label: t`Move to inbox`, onClick: onMove } : undefined}>
      <span className="flex min-w-0 items-center gap-2">
        <ProductMark inbox={shown} size="sm" />
        <span className="truncate font-medium">{shown.name}</span>
        {source && <span className="shrink-0 text-muted-foreground">· {sourceText[source]}</span>}
      </span>
    </Section>
  )
}
