import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { useAddress } from "@/hooks/use-address"
import { daysBetween } from "@/features/reports/data"
import { ReportNav } from "@/features/reports/ReportNav"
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
    <div className="w-40">
      <PickSelect
        label={t`Product`}
        value={id || ALL}
        options={[[ALL, t`All products`], ...products.map((p): [string, string] => [p.id, p.inbox.name])]}
        onChange={(v) => set({ product: v === ALL ? "" : v })}
      />
    </div>
  )
}

function span(from: string, to: string, locale: string) {
  const day = (d: string) => new Date(`${d}T12:00:00Z`)
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(day(from), day(to))
}

export function Compared({
  range,
  previous,
}: {
  range: { from: string; to: string }
  previous?: { from: string; to: string }
}) {
  const { i18n } = useLingui()
  const now = span(range.from, range.to, i18n.locale)
  if (!previous) return <>{now}</>
  const days = daysBetween(range.from, range.to)
  const before = span(previous.from, previous.to, i18n.locale)
  return (
    <Trans>
      {now} · compared with the previous <Plural value={days} one="day" other="# days" /> ({before})
    </Trans>
  )
}

export function ReportPage({
  title,
  meta,
  actions,
  aside,
  children,
}: {
  title: string
  meta?: React.ReactNode
  actions?: React.ReactNode
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Page title={title} heading={title} meta={meta ?? " "} actions={actions} aside={aside} tabs={<ReportNav />}>
      {children}
    </Page>
  )
}
