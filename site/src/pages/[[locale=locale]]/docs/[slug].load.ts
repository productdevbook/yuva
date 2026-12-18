import { ordered, slugOf } from "#app/lib/docs"
import { localeEntry } from "#app/lib/locale-entries"
import { locales } from "#app/lib/routes"

export const entries = () =>
  locales.flatMap((locale) => ordered(locale).map((doc) => ({ ...localeEntry(locale), slug: slugOf(doc) })))
export const dynamicParams = false
