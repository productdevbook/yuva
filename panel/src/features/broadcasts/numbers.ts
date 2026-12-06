import { useLingui } from "@lingui/react/macro"

export function useNumber() {
  const { i18n } = useLingui()
  const format = new Intl.NumberFormat(i18n.locale)
  return (n: number) => format.format(n)
}

export function usePercent() {
  const { i18n } = useLingui()
  const format = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  return (n: number) => format.format(n)
}
