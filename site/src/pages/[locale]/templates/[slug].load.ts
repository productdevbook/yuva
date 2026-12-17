import { otherLocales } from "#app/lib/locale-entries"
import { templates } from "#app/lib/templates"

export const entries = () =>
  otherLocales.flatMap((locale) => templates().map((template) => ({ locale, slug: template.slug })))
export const dynamicParams = false
