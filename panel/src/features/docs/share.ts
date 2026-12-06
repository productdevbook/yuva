import { useLingui } from "@lingui/react/macro"

export function useShare() {
  const { i18n } = useLingui()
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" })
  return ({ up, down }: { up: number; down: number }) => (up + down > 0 ? percent.format(up / (up + down)) : undefined)
}
