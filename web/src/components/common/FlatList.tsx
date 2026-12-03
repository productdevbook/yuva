import { useLingui } from "@lingui/react/macro"

export function useDayLabel() {
  const { t, i18n } = useLingui()
  return (iso: string) => {
    const d = new Date(iso)
    const today = new Date()
    const yesterday = new Date()
    yesterday.setDate(today.getDate() - 1)
    if (d.toDateString() === today.toDateString()) return t`Today`
    if (d.toDateString() === yesterday.toDateString()) return t`Yesterday`
    const sameYear = d.getFullYear() === today.getFullYear()
    return new Intl.DateTimeFormat(
      i18n.locale,
      sameYear ? { weekday: "long", day: "numeric", month: "long" } : { dateStyle: "long" }
    ).format(d)
  }
}

export function groupRuns<T>(items: T[], keyOf: (item: T) => string) {
  const out: { key: string; items: T[] }[] = []
  for (const item of items) {
    const key = keyOf(item)
    const last = out.at(-1)
    if (last && last.key === key) last.items.push(item)
    else out.push({ key, items: [item] })
  }
  return out
}

export function dayOf(iso: string) {
  return new Date(iso).toDateString()
}
