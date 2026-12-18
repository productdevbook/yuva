import { ordered, slugOf } from "#app/lib/docs"
import { otherLocales } from "#app/lib/locale-entries"

export const entries = () =>
  otherLocales.flatMap((locale) => ordered(locale).map((doc) => ({ locale, slug: slugOf(doc) })))
export const dynamicParams = false
