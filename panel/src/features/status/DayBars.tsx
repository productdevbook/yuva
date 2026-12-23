import { useLingui } from "@lingui/react/macro"

export function usePercent() {
  const { i18n } = useLingui()
  const fmt = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 2 })
  return (v: number) => fmt.format(v / 100)
}
