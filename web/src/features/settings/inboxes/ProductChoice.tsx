import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { Inbox } from "@/lib/api"
import { isSupport, useInboxes } from "@/lib/workspace"

const GENERIC = new Set(["mail", "email", "inbox", "support", "help", "team"])

function words(name: string) {
  const all = name
    .toLocaleLowerCase()
    .replace(/e-mail/g, "email")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  while (all.length > 1 && GENERIC.has(all[all.length - 1])) all.pop()
  return all.join(" ")
}

function suggestionFor(name: string, products: Inbox[]) {
  const mail = words(name)
  const matches = mail ? products.filter((p) => words(p.name) === mail) : []
  return matches.length === 1 ? matches[0] : undefined
}

export function ProductChoice({
  id,
  name,
  value,
  disabled,
  onChange,
}: {
  id?: string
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
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect
        id={id}
        size="sm"
        className="w-60 max-w-full"
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        aria-label={id ? undefined : t`Product`}
        data-testid="inbox-product"
      >
        <NativeSelectOption value="">{t`No product`}</NativeSelectOption>
        {hidden && <NativeSelectOption value={value}>{t`A product you cannot see`}</NativeSelectOption>}
        {products.map((p) => (
          <NativeSelectOption key={p.id} value={p.id}>
            {p.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {suggested && (
        <Button
          type="button"
          variant="line"
          size="bar"
          onClick={() => onChange(suggested.id)}
          data-testid="inbox-product-suggestion"
        >
          <Trans>Belongs to {product}?</Trans>
        </Button>
      )}
    </div>
  )
}
