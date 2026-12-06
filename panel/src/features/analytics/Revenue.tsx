import { Trans, useLingui } from "@lingui/react/macro"

import type { Stat } from "@/components/Stats"
import { formatMoney } from "@/features/analytics/text"
import type { AnalyticsRevenue } from "@/lib/api"

export function RevenueAmounts({ revenue }: { revenue?: AnalyticsRevenue[] }) {
  const { i18n } = useLingui()
  return revenue?.map((r) => (
    <span key={r.currency} className="block whitespace-nowrap">
      {formatMoney(r.total, r.currency, r.digits, i18n.locale)}
    </span>
  ))
}

export function useRevenueStats() {
  const { t, i18n } = useLingui()
  return (revenue: AnalyticsRevenue[] = []): Stat[] =>
    revenue.map((r) => {
      const avg = formatMoney(r.average, r.currency, r.digits, i18n.locale)
      const n = new Intl.NumberFormat(i18n.locale).format(r.events)
      return {
        key: r.currency,
        label: revenue.length > 1 ? `${t`Revenue`} ${r.currency}` : t`Revenue`,
        value: formatMoney(r.total, r.currency, r.digits, i18n.locale),
        note: (
          <Trans>
            {n} payments, {avg} on average
          </Trans>
        ),
      }
    })
}
