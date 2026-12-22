import type { ReactNode } from "react"
import { landingCopy, SLOT, SLOT2 } from "#app/copy/landing"
import { landingMoreCopy } from "#app/copy/landing-more"
import { siteCopy } from "#app/copy/site"
import { i18nFor } from "#app/i18n"
import { bcp47, type Locale } from "#app/lib/routes"

export function copyFor(locale: Locale) {
  const i18n = i18nFor(locale)
  const tag = bcp47[locale]
  return {
    locale,
    tag,
    unit: (n: number, unit: "hour" | "minute") =>
      new Intl.NumberFormat(tag, { style: "unit", unit, unitDisplay: "narrow" }).format(n),
    c: landingCopy(i18n),
    m: landingMoreCopy(i18n),
    s: siteCopy(i18n),
    num: (n: number, digits = 0) =>
      new Intl.NumberFormat(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n),
    day: (iso: string, opts: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" }) =>
      new Intl.DateTimeFormat(tag, { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)),
    range: (from: string, to: string) =>
      new Intl.DateTimeFormat(tag, { month: "long", day: "numeric", timeZone: "UTC" }).formatRange(
        new Date(`${from}T12:00:00Z`),
        new Date(`${to}T12:00:00Z`)
      ),
    upper: (s: string) => s.toLocaleUpperCase(tag),
  }
}

export type Ctx = ReturnType<typeof copyFor>

export const fill = (str: string, a: string, b = "") => str.replaceAll(SLOT, a).replaceAll(SLOT2, b)

export function slot(str: string, a: ReactNode, b?: ReactNode) {
  return str
    .split(new RegExp(`(${SLOT}|${SLOT2})`))
    .map((part, i) => (part === SLOT ? <span key={i}>{a}</span> : part === SLOT2 ? <span key={i}>{b}</span> : part))
}
