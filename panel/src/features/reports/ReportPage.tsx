import { useLingui } from "@lingui/react/macro"

import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { useAddress } from "@/hooks/use-address"
import { useProduct, useProducts } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

const ALL = "all"

export function ProductPick() {
  const { t } = useLingui()
  const { set } = useAddress()
  const { id } = useProduct()
  const products = (useProducts() ?? []).filter((p) => p.id === id || isSupport(p.inbox))
  if (products.length < 2 && !id) return null
  return (
    <div className="w-40 max-sm:w-full">
      <PickSelect
        label={t`Product`}
        value={id || ALL}
        options={[[ALL, t`All products`], ...products.map((p): [string, string] => [p.id, p.inbox.name])]}
        onChange={(v) => set({ product: v === ALL ? "" : v })}
      />
    </div>
  )
}

export function spanOf(from: string, to: string, locale: string) {
  const day = (d: string) => new Date(`${d}T12:00:00Z`)
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(day(from), day(to))
}

export function PeriodLine({ range, today }: { range: { from: string; to: string }; today: string }) {
  const { t, i18n } = useLingui()
  const span = spanOf(range.from, range.to, i18n.locale)
  return <span>{range.to >= today ? `${span} · ${t`today included so far`}` : span}</span>
}

export function ReportPage({
  title,
  meta,
  actions,
  aside,
  tabs,
  children,
}: {
  title: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  aside?: React.ReactNode
  tabs?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Page title={title} heading={title} meta={meta ?? " "} actions={actions} aside={aside} nav={tabs}>
      {children}
    </Page>
  )
}
