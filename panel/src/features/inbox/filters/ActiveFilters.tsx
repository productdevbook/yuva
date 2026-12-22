import { useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { RemovableChip } from "@/components/RemovableChip"
import type { InboxAddress } from "@/features/inbox/address"
import { useChoices } from "@/features/inbox/filters/useChoices"

export function ActiveFilters({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { params, href, scope } = address
  const product = scope?.inbox.name
  return (
    <div className="flex flex-wrap gap-1">
      {product && (
        <RemovableChip
          label={t`Remove the filter ${product}`}
          onRemove={() => void navigate(href({ product: undefined }))}
        >
          {product}
        </RemovableChip>
      )}
      {useChoices(address).map((c) => {
        const value = params.get(c.key)
        if (!value) return null
        const { label } = c
        const picked = c.several
          ? value
              .split(",")
              .map((v) => c.options.find(([o]) => o === v)?.[1] ?? v)
              .join(", ")
          : value
        return (
          <RemovableChip
            key={c.key}
            label={t`Remove the filter ${label}`}
            onRemove={() => void navigate(href({ [c.key]: undefined }))}
          >
            {c.options.find(([v]) => v === value && !c.several)?.[1] ?? `${label}: ${picked}`}
          </RemovableChip>
        )
      })}
    </div>
  )
}
