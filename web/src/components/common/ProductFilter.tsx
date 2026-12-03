import { useLingui } from "@lingui/react/macro"
import { useSearchParams } from "react-router"

import { ProductCrumb } from "@/components/shell/ProductCrumb"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { isSupport, useInboxes } from "@/lib/workspace"

export function useProductScope() {
  const [params, setParams] = useSearchParams()
  const [global] = useInboxFilter()
  const inboxes = useInboxes().data
  const picked = params.get("inbox") ?? ""
  const chosen = inboxes?.some((i) => i.id === picked) ? picked : ""
  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true }
    )
  return { chosen, inboxId: chosen || global, global, params, set }
}

export function ProductScopeCrumb({
  value,
  onChange,
  support,
  look,
}: {
  value: string
  onChange: (id: string) => void
  support?: boolean
  look?: "crumb" | "chip"
}) {
  const { t } = useLingui()
  const [global] = useInboxFilter()
  const inboxes = (useInboxes().data ?? []).filter((i) => !support || isSupport(i))
  if (global || inboxes.length < 2) return null
  return (
    <ProductCrumb
      products={inboxes.map((i) => ({ id: i.id, name: i.name, color: i.branding.color ?? "" }))}
      value={value}
      onChange={onChange}
      allLabel={t`Every product`}
      look={look}
    />
  )
}
